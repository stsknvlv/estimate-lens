// Server only: sends one real test message to the developer's own messenger account.
// Tokens come from environment variables and never reach the browser. A channel whose variables
// are missing is reported as "not connected" and the page keeps showing only a preview for it.
const WINDOW = 10 * 60 * 1000;
const PER_VISITOR = 3;
const PER_DAY = 40;
const visitors = new Map<string, number[]>();
let day = "";
let today = 0;

function allowed(visitor: string) {
  const now = Date.now();
  const stamp = new Date(now).toISOString().slice(0, 10);
  if (stamp !== day) { day = stamp; today = 0; visitors.clear(); }
  const recent = (visitors.get(visitor) ?? []).filter((at) => now - at < WINDOW);
  if (recent.length >= PER_VISITOR || today >= PER_DAY) return false;
  visitors.set(visitor, [...recent, now]);
  today += 1;
  return true;
}

type Sender = { configured: () => boolean; send: (text: string) => Promise<void> };

async function post(url: string, body: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 200)}`);
}

const env = (k: string) => process.env[k]?.trim() ?? "";

export const SENDERS: Record<string, Sender> = {
  telegram: {
    configured: () => !!env("TELEGRAM_BOT_TOKEN") && !!env("TELEGRAM_CHAT_ID"),
    send: (text) => post(`https://api.telegram.org/bot${env("TELEGRAM_BOT_TOKEN")}/sendMessage`, { chat_id: env("TELEGRAM_CHAT_ID"), text }),
  },
  slack: {
    configured: () => env("SLACK_WEBHOOK_URL").startsWith("https://hooks.slack.com/"),
    send: (text) => post(env("SLACK_WEBHOOK_URL"), { text }),
  },
  whatsapp: {
    // WhatsApp Cloud API (Meta test number). Free text is delivered only inside the 24-hour window
    // that opens when the recipient messages the test number first.
    configured: () => !!env("WHATSAPP_TOKEN") && !!env("WHATSAPP_PHONE_ID") && !!env("WHATSAPP_TO"),
    send: (text) => post(`https://graph.facebook.com/v21.0/${env("WHATSAPP_PHONE_ID")}/messages`,
      { messaging_product: "whatsapp", to: env("WHATSAPP_TO"), type: "text", text: { body: text } },
      { Authorization: `Bearer ${env("WHATSAPP_TOKEN")}` }),
  },
};

const fail = (error: string, status: number) => Response.json({ error }, { status });

/** GET: which channels can send for real on this deployment. */
export function channelStatus() {
  return Response.json(
    Object.fromEntries(Object.entries(SENDERS).map(([id, s]) => [id, s.configured()])),
    { headers: { "Cache-Control": "no-store" } },
  );
}

/** POST { channel, product, text }: sends one demo message to the developer's own account. */
export async function handleNotify(request: Request) {
  const origin = request.headers.get("origin");
  if (request.headers.get("sec-fetch-site") === "cross-site" || (origin && new URL(origin).host !== request.headers.get("host")))
    return fail("Cross-origin requests are disabled.", 403);
  const body = (await request.json().catch(() => null)) as { channel?: unknown; product?: unknown; text?: unknown } | null;
  const sender = typeof body?.channel === "string" ? SENDERS[body.channel] : undefined;
  if (!sender) return fail("This channel is shown as a preview only.", 400);
  if (!sender.configured()) return fail("This channel is not connected on the demo yet.", 503);
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  const product = typeof body?.product === "string" ? body.product.slice(0, 40) : "demo";
  if (!text || text.length > 500) return fail("Message must be 1 to 500 characters.", 400);
  if (!allowed(request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local"))
    return fail("Test message limit reached. Try again later.", 429);
  try {
    await sender.send(`Demo test from ${product}:\n${text}`);
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Notify failed:", error instanceof Error ? error.message.replace(/bot[0-9]+:[\w-]+/g, "bot***") : error);
    return fail("The messenger did not accept the message. Try again later.", 502);
  }
}
