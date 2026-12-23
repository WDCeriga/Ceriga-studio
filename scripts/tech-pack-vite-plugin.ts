import {DESIGN_SPEC_EXTRACTION_PROMPT} from '../shared/designSpecAnalysis.ts'
import { loadEnv, type Plugin } from 'vite'
import { parseTechPackAnalysis, type TechPackDraft } from '../shared/techPackIntake.ts'
import { getTechPackProvider } from '../shared/techPackProvider.ts'
import { reviewAnswersOnServer } from '../shared/techPackServer.ts'
import type { OpenAIConfig } from '../shared/techPackOpenAI.ts'
import {createHash} from 'node:crypto'
import {mkdir,readFile,writeFile,appendFile} from 'node:fs/promises'
import {TECH_PACK_PROMPT,TECH_PACK_ANALYSIS_OUTPUT_SCHEMA,DESIGN_SPEC_ANALYSIS_OUTPUT_SCHEMA} from '../shared/techPackIntake.ts'

/**
 * Local testing of the tech-pack check with OpenAI, without Supabase.
 * Put OPENAI_API_KEY=... in .env (optionally OPENAI_MODEL) (no VITE_ prefix, so it never reaches the browser) and restart `npm run dev`.
 * Dev server only: production uses the tech-pack-intake Supabase Edge Function.
 *   GET  /api/tech-pack/status   -> { ai }
 *   POST /api/tech-pack/analyse  { pdfBase64, filename, purpose } -> { analysis }
 *   POST /api/tech-pack/review   { analysis, answers }            -> { answers }
 */
const MAX_BODY = 30 * 1024 * 1024

function readJson(req: NodeJS.ReadableStream): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > MAX_BODY) { reject(new Error('This file is too large to check (max 20 MB PDF).')); return }
      chunks.push(chunk)
    })
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))) } catch { reject(new Error('Invalid request.')) } })
    req.on('error', reject)
  })
}

export function techPackDevPlugin(): Plugin {
  let openai: OpenAIConfig | null = null
  return {
    name: 'ceriga-tech-pack-dev',
    apply: 'serve',
    configResolved(config) {
      const env = loadEnv(config.mode, config.envDir ?? process.cwd(), '')
      openai = env.CERIGA_ALLOW_UNMETERED_AI === '1' && env.OPENAI_API_KEY ? { apiKey: env.OPENAI_API_KEY, model: env.OPENAI_MODEL || undefined,
        onUsage:async metric=>{await mkdir('node_modules/.cache/tech-pack-ai',{recursive:true});await appendFile('node_modules/.cache/tech-pack-ai/usage.jsonl',JSON.stringify(metric)+'\n')},
      } : null
    },
    configureServer(server) {
      server.middlewares.use('/api/tech-pack', async (req, res) => {
        const send = (status: number, body: unknown) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(body)) }
        try {
          const action = (req.url ?? '').replace(/^\/+|\?.*$/g, '')
          if (req.method === 'GET' && action === 'status') return send(200, { ai: Boolean(openai) })
          if (req.method !== 'POST') return send(405, { error: 'Use POST.' })
          const provider = getTechPackProvider(openai)
          if (!provider) return send(503, { error: 'Use the signed-in production AI service. Direct local provider calls require the explicit CERIGA_ALLOW_UNMETERED_AI=1 developer override.' })
          const input = await readJson(req)
          if (action === 'analyse') {
            if (typeof input.pdfBase64 !== 'string' || !input.pdfBase64) return send(400, { error: 'Missing PDF.' })
            const pdf = new Uint8Array(Buffer.from(input.pdfBase64, 'base64'))
            if(pdf.length>20*1024*1024||!Buffer.from(pdf.subarray(0,1024)).toString().includes('%PDF-'))return send(400,{error:'Choose a readable PDF under 20 MB.'})
            const cacheKey=createHash('sha256').update(pdf).update(JSON.stringify([input.purpose,input.designSpec===true?DESIGN_SPEC_EXTRACTION_PROMPT:'',openai?.model,TECH_PACK_PROMPT,input.designSpec===true?DESIGN_SPEC_ANALYSIS_OUTPUT_SCHEMA:TECH_PACK_ANALYSIS_OUTPUT_SCHEMA])).digest('hex')
            const cachePath=`node_modules/.cache/tech-pack-ai/${cacheKey}.json`
            try{return send(200,{analysis:parseTechPackAnalysis(JSON.parse(await readFile(cachePath,'utf8'))),cached:true})}catch{/* No usable saved result. */}
            const analysis = parseTechPackAnalysis(await provider.analyse({
              pdf, designSpec:input.designSpec===true, filename: String(input.filename ?? 'techpack.pdf'), purpose: input.purpose === 'sample' ? 'sample' : 'quote', signal: AbortSignal.timeout(170000),
            }))
            await mkdir('node_modules/.cache/tech-pack-ai',{recursive:true})
            await writeFile(cachePath,JSON.stringify(analysis))
            return send(200, { analysis })
          }
          if (action === 'review') {
            const answers = input.answers as TechPackDraft['answers']
            // Locally the browser's earlier verdicts are kept for unchanged answers; the Edge Function keeps its own copy instead.
            return send(200, { answers: await reviewAnswersOnServer(provider, parseTechPackAnalysis(input.analysis), answers, answers) })
          }
          return send(404, { error: 'Unknown action.' })
        } catch (error) {
          const message = error instanceof Error ? error.message : 'The request failed.'
          // Surface provider errors plainly (bad key, no credit, rate limit) without leaking request details.
          const status = (error as { status?: number }).status
          send(status && status >= 400 && status < 600 ? status : 500, { error: message })
        }
      })
    },
  }
}
