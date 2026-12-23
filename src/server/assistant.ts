import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import { env } from "@/lib/env";

export const MODEL = "claude-opus-5-6";

/**
 * One question to the model with an answer of a fixed shape. null: it could not answer.
 * Neither the question nor the answer is logged: both may speak of a customer.
 */
export async function askModel<T extends z.ZodType>({ system, text, reply, maxTokens = 16_000, timeout = 45_000 }: {
  system: string; text: string; reply: T; maxTokens?: number; timeout?: number;
}): Promise<z.output<T> | null> {
  const apiKey = env.anthropicKey;
  if (!apiKey) return null;
  const client = new Anthropic({ apiKey, timeout, maxRetries: 0, logLevel: "off" });
  try {
    const response = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: maxTokens,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system,
      messages: [{ role: "user", content: text }],
      output_config: { effort: "low", format: betaZodOutputFormat(reply) },
    });
    if (response.stop_reason === "end_turn" && response.parsed_output) return reply.parse(response.parsed_output);
    console.error("assistant stopped", response.stop_reason);
  } catch (error) {
    console.error("assistant failed", error instanceof Anthropic.APIError ? (error.status ?? error.name) : "unreadable answer");
  }
  return null;
}
