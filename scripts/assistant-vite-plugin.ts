import {createAiUsageMeter} from '../shared/aiUsage.ts'
import { loadEnv, type Plugin } from 'vite'
import { appendFile, mkdir } from 'node:fs/promises'
import { assistantModelConfig, type AssistantModelConfig } from '../shared/assistant/models.ts'
import approvedLessons from '../shared/assistant/approved-lessons.json' with { type: 'json' }
import { AssistantRequestError, editAssistantImage, generateAssistantImage, generateGarmentRender, sanitiseTurn, streamAssistantStep } from '../shared/assistant/server.ts'

/**
 * Ceriga AI while developing, without Supabase. Reads OPENAI_API_KEY (and optional CERIGA_AI_MODEL, CERIGA_AI_REASONING,
 * OPENAI_IMAGE_MODEL) from .env; nothing reaches the browser bundle. Production uses the ceriga-assistant Edge Function.
 *   GET  /api/assistant/status -> { ai, model }
 *   POST /api/assistant/step   { builder, input, context } -> NDJSON events
 *   POST /api/assistant/image  { prompt, kind, transparent, colours } -> { image }
 *   POST /api/assistant/edit   { image, change, size, transparent } -> { image, transparent }  (change part of a picture)
 *   POST /api/assistant/render { reference, brief, view } -> { image }  (Real view)
 */
const MAX_BODY = 40 * 1024 * 1024
const LOG = 'node_modules/.cache/ceriga-ai'

function readJson(req: NodeJS.ReadableStream): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    req.on('data', (chunk: Buffer) => { size += chunk.length; if (size > MAX_BODY) { reject(new AssistantRequestError('The attachments are too large. Send fewer or smaller images.', 413)); return } chunks.push(chunk) })
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))) } catch { reject(new AssistantRequestError('Invalid request.')) } })
    req.on('error', reject)
  })
}

export function assistantDevPlugin(): Plugin {
  let config: AssistantModelConfig | null = null
  return {
    name: 'ceriga-assistant-dev',
    apply: 'serve',
    configResolved(resolved) {
      const env = loadEnv(resolved.mode, resolved.envDir ?? process.cwd(), '')
      config = env.CERIGA_ALLOW_UNMETERED_AI === '1' ? assistantModelConfig(name => env[name]) : null
    },
    configureServer(server) {
      server.middlewares.use('/api/assistant', async (req, res) => {
        const send = (status: number, body: unknown) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(body)) }
        const action = (req.url ?? '').replace(/^\/+|\?.*$/g, '')
        try {
          if (req.method === 'GET' && action === 'status') return send(200, { ai: Boolean(config), model: config?.chatModel ?? null, lessons: (approvedLessons as unknown[]).length })
          if (req.method !== 'POST') return send(405, { error: 'Use POST.' })
          if (!config) return send(503, { error: 'Ceriga AI is not set up. Use the signed-in production AI service. Direct local provider calls require the explicit CERIGA_ALLOW_UNMETERED_AI=1 developer override.' })
          const body = await readJson(req)
          const meter=createAiUsageMeter({userId:'00000000-0000-0000-0000-000000000000',action:action==='render'?'real_view':action==='image'||action==='edit'?'artwork_image':'assistant_step'},async metric=>{await mkdir(LOG,{recursive:true});await appendFile(`${LOG}/usage.jsonl`,JSON.stringify(metric)+'\n')})
          const meteredConfig={...config,fetchImpl:meter.fetch}
          const controller = new AbortController()
          res.on('close', () => { if (!res.writableEnded) controller.abort() })
          if (action === 'image') return send(200, await generateAssistantImage(meteredConfig, body, AbortSignal.any([controller.signal, AbortSignal.timeout(150000)])))
          if (action === 'edit') return send(200, await editAssistantImage(meteredConfig, body, AbortSignal.any([controller.signal, AbortSignal.timeout(150000)])))
          if (action === 'render') return send(200, await generateGarmentRender(meteredConfig, body, AbortSignal.any([controller.signal, AbortSignal.timeout(170000)])))
          if (action !== 'step') return send(404, { error: 'Unknown action.' })
          const turn = sanitiseTurn(body, config.vision)
          res.statusCode = 200
          res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8')
          res.setHeader('Cache-Control', 'no-cache, no-transform')
          res.flushHeaders?.()
          await streamAssistantStep(meteredConfig, turn, event => { if (!res.writableEnded) res.write(JSON.stringify(event) + '\n') },
            AbortSignal.any([controller.signal, AbortSignal.timeout(180000)]),
            undefined)
          await meter.flush()
          res.end()
        } catch (error) {
          if (res.headersSent) { res.end(JSON.stringify({ type: 'error', message: 'The request failed.' }) + '\n'); return }
          const status = error instanceof AssistantRequestError ? error.status : 500
          send(status, { error: error instanceof Error ? error.message : 'The request failed.' })
        }
      })
    },
  }
}
