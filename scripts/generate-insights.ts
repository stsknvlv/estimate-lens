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

const MODEL = process.env.GEMINI_MODEL ?? "gemini-3.5-flash";
const data: Dataset = JSON.parse(readFileSync("data/tasks.json", "utf8"));
const facts = buildFacts(data);
const today = new Date().toISOString().slice(0, 10);
const template = templateInsights(facts, today);

async function fromGemini(key: string): Promise<Insights> {
  const prompt = `You are a delivery lead writing a short estimation review for a software team's retro.
Use only the FACTS below. In them, "factor" is tracked time / estimated time (1.30 = ran 30% over),
"accurateShare" is the share of tasks within ±20% of the estimate, "p80" covers 4 of 5 tasks,
"early*" are the sprints before the estimation retro and "late*" the sprints after it.

Write 6 findings, one each about: the worst task type, the #legacy tag, large tasks vs medium ones,
the most padded task type (factor below 1), the spread between people, and the trend after the retro.

Rules:
- Say "took 1.66× the estimate" or "ran 66% over". Never write "factor", "accurate share", "spread", "P80" or other field names.
- Titles: a plain claim of 3 to 7 words. Bodies: 1 or 2 short sentences with the key numbers.
  Actions: 1 concrete sentence the team can do next sprint.
- People: talk about habits and task mix, never blame a person.
- Headline exactly: "Work takes X× the estimate" with the overall number.
- Summary: 2 or 3 sentences, hours rounded to whole numbers.
- Never use a number that is not in the facts. No marketing words, no exclamation marks.

Return JSON: {"headline": string, "summary": string,
"findings": [{"title": string, "body": string, "action": string, "tone": "overrun"|"padding"|"good"}]}

FACTS:
${JSON.stringify(facts, (k, v) => (typeof v === "number" ? Math.round(v * 100) / 100 : v))}`;

  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: "application/json", temperature: 0.5 },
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
