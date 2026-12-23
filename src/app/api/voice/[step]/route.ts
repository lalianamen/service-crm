import { validateRequest } from "twilio/lib/webhooks/webhooks";
import { env } from "@/lib/env";
import { answerCall, type VoiceStep } from "@/server/voice";

const steps: VoiceStep[] = ["incoming", "dialed", "said", "ended"];

/** Called by Twilio. The signature proves it: nobody else knows the token of the account. */
export async function POST(request: Request, { params }: { params: Promise<{ step: string }> }) {
  const name = (await params).step;
  const step = steps.find((s) => s === name);
  const token = env.twilioToken;
  if (!step || !token) return new Response(null, { status: 404 });
  const fields = Object.fromEntries(new URLSearchParams(await request.text()));
  if (!validateRequest(token, request.headers.get("x-twilio-signature") ?? "", `${env.appUrl}/api/voice/${step}`, fields)) return new Response(null, { status: 403 });
  return new Response(await answerCall(step, fields), { headers: { "Content-Type": "text/xml" } });
}
