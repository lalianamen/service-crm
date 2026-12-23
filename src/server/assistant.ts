import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";
import { env } from "@/lib/env";

export const MODEL = "claude-opus-5-6";
/** On the free AI of the hosting: a fortieth of the price, so its credits last for the site itself. */
export const FREE_MODEL = "claude-haiku-5-5";

/**
 * One question to the model with an answer of a fixed shape. null: it could not answer.
 * Photos are JPEG in base64 and stand before the text, numbered. Neither the question nor the answer is logged: both may speak of a customer.
 */
export async function askModel<T extends z.ZodType>({ system, text, photos = [], reply, maxTokens = 16_000, timeout = 45_000 }: {
  system: string; text: string; photos?: string[]; reply: T; maxTokens?: number; timeout?: number;
}): Promise<z.output<T> | null> {
  const apiKey = env.anthropicKey;
  if (!apiKey) return null;
  const client = new Anthropic({ apiKey, timeout, maxRetries: 0, logLevel: "off" });
  const content = photos.length === 0 ? text : [
    ...photos.flatMap((data, i) => [
      { type: "text" as const, text: `Photo ${i + 1}:` },
      { type: "image" as const, source: { type: "base64" as const, media_type: "image/jpeg" as const, data } },
    ]),
    { type: "text" as const, text },
  ];
  const request = { max_tokens: maxTokens, system, messages: [{ role: "user" as const, content }] };
  // small print is read better with some thought
  const effort = photos.length > 0 ? "medium" as const : "low" as const;
  try {
    // the hosting passes no beta headers on, and a request with a beta field would be refused there
    const response = env.freeAssistant
      ? await client.messages.parse({ ...request, model: FREE_MODEL, output_config: { effort, format: zodOutputFormat(reply) } })
      : await client.beta.messages.parse({
          ...request, model: MODEL, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default", output_config: { effort, format: betaZodOutputFormat(reply) },
        });
    if (response.stop_reason === "end_turn" && response.parsed_output) return reply.parse(response.parsed_output);
    console.error("assistant stopped", response.stop_reason);
  } catch (error) {
    console.error("assistant failed", error instanceof Anthropic.APIError ? (error.status ?? error.name) : "unreadable answer");
  }
  return null;
}
