// Builds data/insights.json, the plain-language brief shown on the dashboard.
//
// With GEMINI_API_KEY set (free tier is enough), Gemini writes the headline,
// summary and findings from the computed facts. Without it, a deterministic
// template is used. The numeric rules (multiplier, buffer) always come from
// the analysis, never from the model, so the numbers cannot be hallucinated.
//
// Usage: npm run generate:insights   (reads .env.local if present)

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { buildFacts, templateInsights, type Finding, type Insights } from "../lib/insights";
import type { Dataset } from "../lib/types";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const MODEL = process.env.GEMINI_MODEL ?? "gemini-2.5-flash";
const data: Dataset = JSON.parse(readFileSync("data/tasks.json", "utf8"));
const facts = buildFacts(data);
const today = new Date().toISOString().slice(0, 10);
const template = templateInsights(facts, today);

async function fromGemini(key: string): Promise<Insights> {
  const prompt = `You are a delivery lead explaining estimation accuracy to a software team.
Use only the facts below. "factor" is tracked time divided by estimated time (1.30 = took 30% longer).
"accurateShare" is the share of tasks within ±20% of the estimate. "spread" is P80/P20.
Write in plain English, short sentences, no jargon, no blame. Quote real numbers from the facts.

Return JSON: {"headline": string (max 8 words), "summary": string (2-3 sentences),
"findings": [{"title": string, "body": string (1-2 sentences), "action": string (1 sentence), "tone": "overrun"|"padding"|"good"}]}
with 5 or 6 findings covering task types, tags, task size, people (as a team habit, not a judgement) and the trend over sprints.

FACTS:
${JSON.stringify(facts, (k, v) => (typeof v === "number" ? Math.round(v * 100) / 100 : v))}`;

  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: "application/json", temperature: 0.4 },
    }),
  });
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${await res.text()}`);
  const body = await res.json();
  const parsed = JSON.parse(body.candidates[0].content.parts[0].text) as { headline: string; summary: string; findings: Finding[] };
  return { ...template, source: "gemini", model: MODEL, headline: parsed.headline, summary: parsed.summary, findings: parsed.findings };
}

async function main() {
  const key = process.env.GEMINI_API_KEY;
  let insights = template;
  if (key) {
    try {
      insights = await fromGemini(key);
    } catch (err) {
      console.warn(`Gemini failed, falling back to the template: ${(err as Error).message}`);
    }
  } else {
    console.log("GEMINI_API_KEY not set, using the deterministic template.");
  }

  writeFileSync("data/insights.json", JSON.stringify(insights, null, 2) + "\n");
  console.log(`Wrote data/insights.json (source: ${insights.source})`);
}

main();
