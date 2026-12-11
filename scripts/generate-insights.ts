// Builds data/insights.json, the plain-language brief shown on the dashboard.
//
// With GEMINI_API_KEY set (free tier is enough), Gemini writes the headline,
// summary and findings from the computed facts. Without it, a deterministic
// template is used. The numeric rules (multiplier, buffer) always come from
// the analysis, never from the model, so the numbers cannot be hallucinated.
//
// Usage: npm run generate:insights   (reads .env.local if present)

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { buildFacts, templateInsights, unsupportedNumbers, type Finding, type Insights } from "../lib/insights";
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

Write 6 findings, one each about: the worst task type, the #legacy tag, task size (which size bucket overruns most and why that is plausible),
the most padded task type (factor below 1), the spread between people, and the trend after the retro.

Rules:
- The reader is a project manager, not an analyst. Express every ratio as a percentage: a factor of 1.66 is "took 66% longer than estimated", 0.82 is "finished 18% faster than estimated". Never write "×", "factor", "accurate share", "spread", "P80", "median" or other field names.
- Write shares as percentages (0.35 -> 35%). Call accurate tasks "within ±20% of the estimate", never "within bounds" or "accurate bounds".
- Titles: a plain claim of 3 to 7 words in sentence case (only the first word capitalised). Bodies: 1 or 2 short sentences with the key numbers.
  Actions: 1 concrete sentence the team can do next sprint.
- People: the team is fictional, so name the two people at either end, and frame it as habits and task mix, not blame.
- Tones: "overrun" for work that ran over (including the people finding), "padding" for work that finished early, "good" only for the trend.
- Summary: 2 or 3 sentences. Round every hour figure to a whole number everywhere (248.5 -> 249).
- Never use a number that is not in the facts. No marketing words, no exclamation marks.

Return JSON: {"summary": string,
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
  const parsed = JSON.parse(body.candidates[0].content.parts[0].text) as { summary: string; findings: Finding[] };
  const text = [parsed.summary, ...parsed.findings.flatMap((f) => [f.title, f.body, f.action])].join(" ");
  const bad = unsupportedNumbers(text, facts);
  if (bad.length) throw new Error(`numbers not found in the facts: ${bad.join(", ")}`);
  return { ...template, source: "gemini", model: MODEL, summary: parsed.summary, findings: parsed.findings };
}

async function main() {
  const key = process.env.GEMINI_API_KEY;
  let insights = template;
  if (key) {
    // Retry a few times: the model is sometimes overloaded or slips a number.
    for (let attempt = 1; attempt <= 4 && insights.source === "template"; attempt++) {
      try {
        insights = await fromGemini(key);
      } catch (err) {
        console.warn(`Attempt ${attempt}: ${(err as Error).message.slice(0, 160)}`);
        await new Promise((r) => setTimeout(r, 3000 * attempt));
      }
    }
    if (insights.source === "template") console.warn("Gemini gave no usable answer, using the template.");
  } else {
    console.log("GEMINI_API_KEY not set, using the deterministic template.");
  }

  writeFileSync("data/insights.json", JSON.stringify(insights, null, 2) + "\n");
  console.log(`Wrote data/insights.json (source: ${insights.source})`);
}

main();
