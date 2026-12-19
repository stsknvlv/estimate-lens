// Minimal Jira Cloud REST v3 client for the local seed and import scripts.
// Never imported by the web app: the deployed demo makes no Jira calls.
// Auth is HTTP Basic with the account email and an API token (JIRA_EMAIL, JIRA_TOKEN).

import { existsSync } from "node:fs";

/** Loads .env.local, then a shared Jira credentials file kept outside the repos (JIRA_ENV_FILE overrides the path). */
export function loadJiraEnv() {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const shared = process.env.JIRA_ENV_FILE ?? "../../Claude Files/jira.env";
  if (existsSync(shared)) process.loadEnvFile(shared);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function requireEnv(name: string) {
  const value = process.env[name];
  if (!value) {
    console.error(`Missing ${name}. Add it to .env.local (see .env.example).`);
    process.exit(1);
  }
  return value;
}

export function jiraClient() {
  const site = (process.env.JIRA_SITE ?? "https://stsknvlv.atlassian.net").replace(/\/$/, "");
  const auth = "Basic " + Buffer.from(`${requireEnv("JIRA_EMAIL")}:${requireEnv("JIRA_TOKEN")}`).toString("base64");
  return async function jira<T = any>(method: string, path: string, body?: unknown): Promise<T> {
    for (let attempt = 0; attempt < 5; attempt++) {
      const res = await fetch(site + path, {
        method,
        headers: { Authorization: auth, Accept: "application/json", "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (res.status === 429) {
        await sleep(Number(res.headers.get("retry-after") ?? 5) * 1000 + 500);
        continue;
      }
      if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${(await res.text()).slice(0, 400)}`);
      const text = await res.text();
      return (text ? JSON.parse(text) : {}) as T;
    }
    throw new Error(`${method} ${path}: still rate limited after 5 attempts`);
  };
}

/** Jira labels cannot contain spaces. */
export const ownerLabel = (name: string) => `owner-${name.split(" ")[0].normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()}`;
export const typeLabel = (type: string) => `type-${type}`;
export const sprintLabel = (n: number) => `sprint-${n}`;
export const adf = (text: string) => ({ type: "doc", version: 1, content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
/** Jira wants durations like "90m". */
export const minutes = (hours: number) => `${Math.max(1, Math.round(hours * 60))}m`;
