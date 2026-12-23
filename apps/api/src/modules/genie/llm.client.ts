import OpenAI from "openai";
import { env } from "../../config/env.js";

let cachedClient: OpenAI | null = null;

/**
 * Provider-agnostic OpenAI-compatible client supporting Gemini, Groq, OpenRouter, and OpenAI.
 * Controlled purely by LLM_API_KEY / LLM_BASE_URL / LLM_MODEL in .env.
 */
export function getLlmClient(): OpenAI {
  if (!env.LLM_API_KEY) {
    throw new Error(
      "LLM_API_KEY is not configured. Add your Gemini/Groq/OpenRouter key to .env to use Genie chat."
    );
  }
  if (!cachedClient) {
    cachedClient = new OpenAI({
      apiKey: env.LLM_API_KEY,
      baseURL: env.LLM_BASE_URL,
      timeout: 45_000,
    });
  }
  return cachedClient;
}

export function estimateLlmCostUsd(promptTokens: number, completionTokens: number): number {
  const inputCost = (promptTokens / 1_000_000) * env.LLM_INPUT_COST_PER_1M;
  const outputCost = (completionTokens / 1_000_000) * env.LLM_OUTPUT_COST_PER_1M;
  return Math.round((inputCost + outputCost) * 1_000_000) / 1_000_000;
}
