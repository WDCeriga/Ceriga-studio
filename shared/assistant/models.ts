/**
 * One place for Ceriga AI model settings. Nothing else names a model.
 * Change models with server environment variables, no rebuild:
 *   CERIGA_AI_MODEL          chat + tool-calling model (falls back to OPENAI_MODEL)
 *   CERIGA_AI_REASONING      none | low | medium | high (default low; "none" for models without reasoning)
 *   CERIGA_AI_VISION         off to stop sending images to a model without vision
 *   OPENAI_IMAGE_MODEL       image generation model
 */
export const DEFAULT_CHAT_MODEL = 'gpt-6.2-astra';
export const DEFAULT_IMAGE_MODEL = 'gpt-image-2.6-sunburst';

export type AssistantModelConfig = {
  apiKey: string;
  /** Optional server-side metering transport; never sent to the browser. */
  fetchImpl?: typeof fetch;
  chatModel: string;
  imageModel: string;
  reasoning: 'none' | 'low' | 'medium' | 'high';
  vision: boolean;
  /** Hard ceiling per model reply. */
  maxOutputTokens: number;
  /** Ceiling when artwork is in reach: a drawing is written out point by point. Only what is used is paid for. */
  drawingOutputTokens?: number;
};

export function assistantModelConfig(env: (name: string) => string | undefined): AssistantModelConfig | null {
  const apiKey = env('OPENAI_API_KEY')?.trim();
  if (!apiKey) return null;
  const reasoning = (env('CERIGA_AI_REASONING') ?? 'low').trim() as AssistantModelConfig['reasoning'];
  return {
    apiKey,
    chatModel: env('CERIGA_AI_MODEL')?.trim() || env('OPENAI_MODEL')?.trim() || DEFAULT_CHAT_MODEL,
    imageModel: env('OPENAI_IMAGE_MODEL')?.trim() || DEFAULT_IMAGE_MODEL,
    reasoning: ['none', 'low', 'medium', 'high'].includes(reasoning) ? reasoning : 'low',
    vision: env('CERIGA_AI_VISION')?.trim() !== 'off',
    maxOutputTokens: 6000,
    drawingOutputTokens: 12000,
  };
}
