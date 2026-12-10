// Minimal ClickUp API v2 client for the local seed and import scripts.
// Never imported by the web app: the deployed demo makes no ClickUp calls.

const BASE = "https://api.clickup.com/api/v2";
export const V3 = "https://api.clickup.com/api/v3";
const MIN_GAP_MS = 650; // the free plan allows 100 requests per minute

let last = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function clickup<T = any>(token: string, method: string, path: string, body?: unknown): Promise<T> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const wait = last + MIN_GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    last = Date.now();

    const res = await fetch(path.startsWith("https://") ? path : BASE + path, {
      method,
      headers: { Authorization: token, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (res.status === 429) {
      const reset = Number(res.headers.get("x-ratelimit-reset")) * 1000;
      await sleep(Math.max(2000, reset ? reset - Date.now() + 500 : 10000));
      continue;
    }
    if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${await res.text()}`);
    const text = await res.text(); // DELETE and some PUTs return an empty body
    return (text ? JSON.parse(text) : {}) as T;
  }
  throw new Error(`${method} ${path}: still rate limited after 5 attempts`);
}

export function requireEnv(name: string) {
  const value = process.env[name];
  if (!value) {
    console.error(`Missing ${name}. Add it to .env.local (see .env.example).`);
    process.exit(1);
  }
  return value;
}

/** Owner and type are stored as tags because the demo people are not real workspace members. */
export const ownerTag = (name: string) => `owner-${name.split(" ")[0].normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()}`;
export const typeTag = (type: string) => `type-${type}`;
