import { afterEach, expect, test, vi } from "vitest";
import { z } from "zod";

vi.mock("server-only", () => ({}));
import { askModel } from "@/server/assistant";

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const ask = async (photos?: string[]) => {
  const sent: { url: string; headers: Headers; body: Record<string, unknown> }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    sent.push({ url: String(url), headers: new Headers(init.headers), body: JSON.parse(String(init.body)) });
    return Response.json({ id: "m", type: "message", role: "assistant", model: "x", stop_reason: "end_turn", content: [{ type: "text", text: '{"ok":true}' }], usage: { input_tokens: 1, output_tokens: 1 } });
  });
  expect(await askModel({ system: "s", text: "t", photos, reply: z.object({ ok: z.boolean() }) })).toEqual({ ok: true });
  return sent[0];
};

test("the free AI of the hosting gets a cheap model and no beta fields", async () => {
  vi.stubEnv("ANTHROPIC_API_KEY", "test");
  vi.stubEnv("ANTHROPIC_BASE_URL", "https://gateway.example.com");
  const { url, headers, body } = await ask(["AAAA"]);
  expect(url).toBe("https://gateway.example.com/v1/messages");
  expect(headers.get("anthropic-beta")).toBeNull();
  expect(body.model).toBe("claude-haiku-5-5");
  expect(body).not.toHaveProperty("fallbacks");
  expect(body.messages).toMatchObject([{ content: [{ text: "Photo 1:" }, { type: "image", source: { data: "AAAA" } }, { text: "t" }] }]);
});

test("the owner's own key gets the best model", async () => {
  vi.stubEnv("ANTHROPIC_API_KEY", "test");
  vi.stubEnv("ANTHROPIC_BASE_URL", "");
  const { headers, body } = await ask();
  expect(headers.get("anthropic-beta")).toContain("server-side-fallback");
  expect(body).toMatchObject({ model: "claude-opus-5-6", fallbacks: "default", messages: [{ content: "t" }] });
});
