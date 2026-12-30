import type { AssistantBuilder } from '../../../../shared/assistant/tools';
import type { BrandKit } from '../../lib/brandKit';
import type { Attachment } from './transport';

/** What a tool run returns to the model (and to the activity list). */
export type ToolOutcome = { ok: true; summary: string; data?: unknown } | { ok: false; error: string };

export type ToolEnv = {
  /** Attachments in this conversation, numbered from 1 in the order they were sent. */
  attachments: Attachment[];
  brand: BrandKit | null;
  /** The user's own words in this request. */
  request?: string;
  generateImage: (request: { prompt: string; kind: string; transparent?: boolean; colours?: string[]; shape?: string }) => Promise<string>;
  editImage: (request: { source: string; change: string }) => Promise<{ image: string; width: number; height: number; transparent: boolean }>;
  signal: AbortSignal;
  /** Show what a long-running tool is doing. */
  progress: (label: string) => void;
};

export type ProductionIssue = { level: 'error' | 'warning' | 'info'; message: string };

/**
 * A Builder plugs into Ceriga AI through one adapter. The adapter is the only thing that touches the Builder's
 * real state, and it uses the Builder's own operations, so AI edits and manual edits share validation and rendering.
 */
export interface AssistantAdapter {
  /** The page the user is on. */
  builder: AssistantBuilder;
  /** Every area the AI can change from here. In a Builder project that's all of them, whatever page is open. */
  scope: AssistantBuilder[];
  /** Shown in the panel header, e.g. "Garment Builder". */
  title: string;
  /** Conversation memory: one per project (or per Asset Studio canvas). */
  memoryKey: string;
  /** Structured, compact state for the model. 'full' adds every option and object. */
  context(detail: 'summary' | 'full'): Record<string, unknown>;
  /** What "this" refers to right now, for the composer chip. */
  selection(): string | null;
  suggestions(): string[];
  check(): ProductionIssue[];
  run(name: string, args: Record<string, unknown>, env: ToolEnv): Promise<ToolOutcome>;
  /** After a change: open the page it was made on, so the user can carry on by hand. */
  reveal?(tool: string, area: AssistantBuilder): void;
  /** Start of an AI reply's changes: all of them become one undo step. */
  beginBatch(label: string): void;
  /** Keep the reply's changes. Returns a handle for undoing them later. */
  commitBatch(): BatchHandle | null;
  /** Put the design back exactly as it was at beginBatch (on failure or stop). */
  rollbackBatch(): void;
}

export type BatchHandle = {
  /** True while nothing has changed since the AI's edit, so it can be undone cleanly. */
  isLatest(): boolean;
  /** Undo just this AI change (one step). */
  undo(): void;
  /** Restore the design from before this change, even after later edits (itself undoable). */
  restore(): void;
};
