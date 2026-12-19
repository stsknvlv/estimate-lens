import test from "node:test";
import assert from "node:assert/strict";
import { channelStatus, handleNotify } from "../lib/notify";

const req = (body: unknown, headers: Record<string, string> = {}) =>
  new Request("http://demo/api/notify", { method: "POST", headers: { host: "demo", ...headers }, body: JSON.stringify(body) });

test("notify: channel not configured, cross-site, unknown channel and long text are refused", async () => {
  for (const k of ["TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID", "SLACK_WEBHOOK_URL"]) delete process.env[k];
  assert.deepEqual(await channelStatus().json(), { telegram: false, slack: false, whatsapp: false });
  assert.equal((await handleNotify(req({ channel: "telegram", text: "hi" }))).status, 503);
  process.env.TELEGRAM_BOT_TOKEN = "123:abc";
  process.env.TELEGRAM_CHAT_ID = "42";
  assert.equal((await handleNotify(req({ channel: "telegram", text: "hi" }, { "sec-fetch-site": "cross-site" }))).status, 403);
  assert.equal((await handleNotify(req({ channel: "teams", text: "hi" }))).status, 400);
  assert.equal((await handleNotify(req({ channel: "telegram", text: "x".repeat(501) }))).status, 400);
});

test("notify: sends to Telegram and rate-limits a single visitor", async () => {
  process.env.TELEGRAM_BOT_TOKEN = "123:abc";
  process.env.TELEGRAM_CHAT_ID = "42";
  const calls: Array<[string, string]> = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string, init: { body: string }) => { calls.push([url, init.body]); return new Response("ok"); }) as typeof fetch;
  try {
    const statuses: number[] = [];
    for (let i = 0; i < 5; i++) statuses.push((await handleNotify(req({ channel: "telegram", product: "P", text: "hello" }, { "x-forwarded-for": "9.9.9.9" }))).status);
    assert.deepEqual(statuses, [200, 200, 200, 429, 429]);
    assert.equal(calls.length, 3);
    assert.match(calls[0][0], /api\.telegram\.org\/bot123:abc\/sendMessage/);
    assert.match(calls[0][1], /Demo test from P/);
  } finally {
    globalThis.fetch = realFetch;
  }
});
