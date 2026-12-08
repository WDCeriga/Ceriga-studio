# Ceriga AI: architecture

Ceriga AI is one assistant that works inside the Garment Builder, Artwork Studio (including the Asset workspace), Labels and Packaging. It changes the real project through the Builder's own operations. It does not keep a parallel copy of the design, and it never writes raw state.

## The loop

```
Panel (AssistantPanel) ──send──▶ useAssistant ──step──▶ server (/api/assistant or Edge Function)
      ▲                              │                         │  OpenAI Responses API, streamed
      │                              │◀──── NDJSON events ─────┘  text · tool · done · error
      │                              │
      │                     tool call? ──▶ adapter.run(name, args) ──▶ Builder operations (setState, studioChange, …)
      │                              │            │
      └──── live canvas update ◀─────┘     function_call_output ──▶ next step (max 28 per reply)
```

- **The browser owns the loop.** The server makes a single model call per step and streams the result. It never sees the design except as the context the client sends, and it cannot change anything itself.
- **The server is stateless.** Calls use `store:false`. Encrypted reasoning is passed back within a reply, and the conversation is replayed from the client (the last 14 messages, plus a recap of older ones).
- **Tools run on the client, through the adapter.** Arguments are validated against the tool's schema (`validateArgs`) before anything runs. A bad call is returned to the model as an error it can correct.

## Files

| Layer | File | Role |
|---|---|---|
| Tool registry | `shared/assistant/tools.ts` | Every tool: name, label, Builders it applies to, risk (`read`, `edit`, `confirm`), JSON schema. Also `validateArgs`. |
| Instructions | `shared/assistant/instructions.ts` | Shared core rules plus one specialist brief per Builder. |
| Knowledge | `shared/assistant/knowledge.ts` | Design and manufacturing notes, each tagged general, manufacturing or Ceriga capability. Searched by the `search_design_knowledge` tool. |
| Models | `shared/assistant/models.ts` | The only place model names and settings live (see "Configuration"). |
| Server | `shared/assistant/server.ts` | `sanitiseTurn` (validates and caps input), `streamAssistantStep`, `generateAssistantImage`. |
| Dev endpoint | `scripts/assistant-vite-plugin.ts` | `/api/assistant/{status,step,image}` in `npm run dev`. Logs token usage to `node_modules/.cache/ceriga-ai/usage.jsonl`. |
| Production endpoint | `supabase/functions/ceriga-assistant/index.ts` | Same actions. Requires a signed-in user. |
| Client transport | `src/app/components/assistant/transport.ts` | Chooses the route, streams steps, reads attachments (PNG, JPG, WebP, SVG rasterised, PDF first 4 pages). |
| Orchestration | `src/app/components/assistant/useAssistant.ts` | Messages, phases, approvals, batches, stop, retry, undo, memory. |
| UI | `AssistantPanel.tsx`, `assistant.css` | Floating panel; on/off button in the Builder top bar. Hidden on phones. |
| Adapter | `src/app/components/assistant/builderAdapter.ts` | Maps each tool to a host operation; builds context, suggestions and production checks per Builder. |
| Operations | `src/app/lib/assistant/artworkOps.ts`, `labelPackagingOps.ts` | Pure functions that build or change elements, labels and packaging using the editors' own defaults and helpers. |
| Host | `src/app/pages/Builder.tsx` (`assistantHost.current = …`) | Connects the adapter to the Builder's real setters, re-read on every render. |

## Pages and scope

In a Builder project the adapter's `scope` is all four areas (garment, artwork, labels, packaging), whatever page is open. Each step sends `builder` (the open page) and `scope`; the server gives the model every area's tools and instructions, and the context has a section per area (`page` names the open one; catalogues are trimmed for areas off screen). Artwork tools work from any page because the garment preview on every page measures the print area. After a successful change, `adapter.reveal(tool, area)` opens that change's page through the host's `showSection`, so the user can carry on by hand. In the Asset Studio the scope is `['artwork']`.

## Changes, undo and rollback

- **One reply is one undo step.** The first change in a reply calls `beginBatch`, which:
  - snapshots the state;
  - saves a version named "Before Ceriga AI: …";
  - routes every `setState` in the reply into a single history entry (`aiHistoryRef`).
- **Commit.** At the end of a reply, `commitBatch` returns a handle. "Undo these changes" uses it to undo while the AI's change is still the latest one; after later edits it restores the snapshot instead. The restore can itself be undone.
- **Rollback.** A failure or a stop puts the exact snapshot back and removes the history entry. The design is never left half-changed. A declined confirmation only skips that one change; the model is told not to retry it.
- **Asset workspace.** Edits there are applied live but untracked, then recorded as one workspace undo step at commit.
- **Destructive tools need approval.** Tools with risk `confirm` (deleting objects, replacing all artwork, deleting a label, removing packaging artwork) pause and show Allow / Don't in the panel.

## Honesty rules (enforced in instructions and in code)

- **No invented specifications.** The assistant never invents measurements, fibre compositions, care text or country of origin.
  - `update_label` rejects placeholder origin text.
  - Packaging dimensions it sets stay marked unconfirmed.
- **Production-ready only when checks pass.** `check_production` runs the adapter's checks: text height, DPI, thin outlines, colour count, AI raster images, label and packaging rules. The assistant may only call a design production-ready when there are no errors.
- **Generated images are raster.** They are placed as images named "AI …" and flagged in the production check. They are never presented as vector.
- **Brand Kit.** The Brand Kit is used as it is. Logos come only from the kit or from the user's uploads.

## Memory

- **Where it's kept.** One conversation per project, across all its pages, stored in `localStorage` under `ceriga.ai.v1:<project>:project` (Asset Studio canvases: `ceriga.ai.v1:asset-<id>:artwork`).
- **Unsaved projects.** A draft key carries over to `project-<id>` on the first save.
- **Images.** Thumbnails are kept; full images stay in the tab only.
- **Clearing.** "New chat" clears the conversation and leaves the design unchanged.

## Configuration

These are read on the server only:

| Variable | Default | Purpose |
|---|---|---|
| `OPENAI_API_KEY` | none | Required. Without it, the panel says the assistant isn't set up. |
| `CERIGA_AI_MODEL` (or `OPENAI_MODEL`) | `gpt-6.2-astra` | Chat and tool model. |
| `OPENAI_IMAGE_MODEL` | `gpt-image-2.6-sunburst` | Image generation. |
| `CERIGA_AI_REASONING` | `low` | Reasoning effort: none, low, medium or high. |
| `CERIGA_AI_VISION` | on | Set to `off` to stop sending images to the model. |

For production, deploy the Edge Function and set the same variables as Supabase function secrets.

## Known limits and next steps

- **Generated and uploaded images are stored as data URLs inside the project JSON**, the same way manual uploads are. Moving all images to Supabase Storage would make projects much smaller. That is a separate change, because the renderers, filters and export currently expect data URLs.
- **The standalone Labels and Packaging pages** (`/labels`, `/packaging`) don't have the panel yet. The Builder sections do.
- **Token usage is logged in dev only.** There is no per-account quota yet.

## Opt-in learning

Settings → Account contains the optional feedback switch, off by default. `learning.ts` saves at most 100 structural traces locally and attempts owner-scoped Supabase sync after the `ai_learning` migration is deployed. Request topics are an allowlisted vocabulary, not raw conversation text. Artwork text, names, project ids, files, images, URLs and arbitrary string arguments are excluded. Numeric settings and hex colours are retained. Undo and corrective follow-ups mark the originating trace.

`node scripts/ai-eval/lessons.mjs reflect <exported-traces.json>` proposes review items from tool failures. It does not activate them. The approve command requires a reviewed proposal with evidence and paired live-conversation evaluations showing a gain with no regressions. Structural contract reports cannot approve a lesson. Reviewed rules ship in `shared/assistant/approved-lessons.json`; the server, not the browser, selects relevant rules. No lessons are approved by default. Core safety, honesty and production instructions remain authoritative.

This is a reviewed development workflow, not automatic model training. The current deterministic suite does not yet supply the full paired live-model evaluation required to approve a lesson.
