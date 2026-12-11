// Turns the numeric analysis into a plain-language brief.
//
// The brief is produced offline and committed to data/insights.json, so
// visitors never trigger an AI call. buildFacts() is the input for both paths:
// the Gemini prompt (scripts/generate-insights.ts) and the deterministic
// template below, which is the fallback when no API key is set.

import { geoMean, groupBy, recommend, sprintTrend, stats, type GroupStats } from "./analysis";
import { addPercent, fmtLonger, tookPhrase } from "./format";
import type { Dataset } from "./types";

export interface Finding {
  title: string;
  body: string;
  action: string;
  tone: "overrun" | "padding" | "good";
}

export interface Insights {
  source: "gemini" | "template";
  model?: string;
  generatedAt: string;
  headline: string;
  summary: string;
  findings: Finding[];
  rules: { key: string; multiplier: number; buffer: number; note: string }[];
}

const pct = (v: number) => `${Math.round(v * 100)}%`;

export function buildFacts(data: Dataset) {
  const { tasks } = data;
  const overall = stats("all", tasks);
  const trend = sprintTrend(tasks);
  const half = Math.floor(trend.length / 2);
  return {
    team: data.team,
    taskCount: tasks.length,
    sprintCount: trend.length,
    overall,
    byType: groupBy(tasks, "type"),
    byTag: groupBy(tasks, "tag", 8),
    byPerson: groupBy(tasks, "assignee"),
    bySize: groupBy(tasks, "size"),
    earlyFactor: geoMean(trend.slice(0, half).map((s) => s.factor)),
    lateFactor: geoMean(trend.slice(half).map((s) => s.factor)),
    earlyAccuracy: trend.slice(0, half).reduce((s, p) => s + p.accurateShare, 0) / half,
    lateAccuracy: trend.slice(half).reduce((s, p) => s + p.accurateShare, 0) / (trend.length - half),
  };
}

export type Facts = ReturnType<typeof buildFacts>;

function ruleNote(g: GroupStats) {
  if (g.spread > 2) return "Results vary a lot: split the task or run a spike first.";
  if (g.median < 0.97) return "Estimates are padded; trim them.";
  if (g.median <= 1.05) return "Estimates are on target; keep doing what you do.";
  return "Consistently underestimated.";
}

export function templateInsights(f: Facts, generatedAt: string): Insights {
  const worstType = f.byType[0];
  const paddedType = [...f.byType].sort((a, b) => a.factor - b.factor)[0];
  const legacy = f.byTag.find((g) => g.key === "legacy");
  const largest = f.bySize.find((g) => g.key.startsWith("Large"));
  const people = f.byPerson;
  const optimist = people[0];
  const cautious = people[people.length - 1];
  const wt = recommend(worstType);

  const findings: Finding[] = [
    {
      tone: "overrun",
      title: `${cap(worstType.key)} work is the biggest blind spot`,
      body: `${cap(worstType.key)} tasks ${tookPhrase(worstType.factor)} on average, and only ${pct(worstType.accurateShare)} landed within ±20% of the estimate. Results vary a lot, so one fixed markup will not fully cover them.`,
      action: `Add ${addPercent(wt.multiplier)}% to ${worstType.key} estimates and run a short spike before committing to anything over 8h.`,
    },
  ];
  if (legacy)
    findings.push({
      tone: "overrun",
      title: "Legacy code hides extra work",
      body: `Tasks tagged #legacy ${tookPhrase(legacy.factor)} across ${legacy.count} tasks. Most of the extra time goes on understanding old code before changing it.`,
      action: `Add ${addPercent(recommend(legacy).multiplier)}% to anything that touches legacy modules, or budget a separate investigation subtask.`,
    });
  const worstSize = f.bySize[0];
  const bestSize = f.bySize[f.bySize.length - 1];
  if (worstSize && worstSize !== bestSize && worstSize.factor - bestSize.factor > 0.05) {
    const isLarge = worstSize === largest;
    findings.push({
      tone: "overrun",
      title: isLarge ? "Big tasks drift the most" : "Small tasks slip more than expected",
      body: `${worstSize.key} tasks ${tookPhrase(worstSize.factor)}, versus ${bestSize.key.split(" ")[0].toLowerCase()} tasks at ${fmtLonger(bestSize.factor)}.`,
      action: isLarge
        ? "Split anything over 8h before the sprint starts; the pieces are estimated more honestly."
        : "Stop estimating anything below an hour; give small tasks a 1–2h floor to cover review and context switching.",
    });
  }
  if (paddedType.factor < 0.97)
    findings.push({
      tone: "padding",
      title: `${cap(paddedType.key)} estimates are padded`,
      body: `${cap(paddedType.key)} tasks finished ${fmtLonger(paddedType.factor)} than estimated. That spare time is capacity the plan does not use.`,
      action: `Trim ${paddedType.key} estimates by about ${-addPercent(recommend(paddedType).multiplier)}% or pull in an extra item each sprint.`,
    });
  findings.push({
    tone: "overrun",
    title: "Estimating habits differ by person",
    body: `${optimist.key}'s tasks ${tookPhrase(optimist.factor)}, while ${cautious.key}'s ${tookPhrase(cautious.factor)}. Part of that is task mix: the people who pick up integrations and legacy bugs overrun more.`,
    action: "Use planning poker for tasks over 4h so optimistic and cautious estimates meet in the middle.",
  });
  findings.push({
    tone: "good",
    title: "The estimation retro worked",
    body: `In the first ${Math.floor(f.sprintCount / 2)} sprints tasks ${tookPhrase(f.earlyFactor)}; since then ${tookPhrase(f.lateFactor)}. Tasks finishing within ±20% of the estimate rose from ${pct(f.earlyAccuracy)} to ${pct(f.lateAccuracy)}.`,
    action: "Keep re-estimating in planning and review this dashboard at each retro.",
  });

  return {
    source: "template",
    generatedAt,
    headline: overallHeadline(f.overall.factor),
    summary: `Across ${f.taskCount} closed tasks in ${f.sprintCount} sprints, ${f.team} tracked ${Math.round(f.overall.trackedHours)}h against ${Math.round(f.overall.estimateHours)}h estimated. The overrun is concentrated in a few places: ${worstType.key} work, legacy code and ${worstSize.key.split(" ")[0].toLowerCase()} tasks. Estimates have improved since the mid-project retro.`,
    findings,
    rules: f.byType.map((g) => {
      const r = recommend(g);
      return { key: g.key, multiplier: r.multiplier, buffer: r.buffer, note: ruleNote(g) };
    }),
  };
}

/** "Tasks take 20% longer than planned." */
export function overallHeadline(factor: number) {
  const n = Math.round((factor - 1) * 100);
  return n === 0 ? "Tasks take as long as planned" : n > 0 ? `Tasks take ${n}% longer than planned` : `Tasks take ${-n}% less time than planned`;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// ----- Guard against invented numbers -----

function collectNumbers(value: unknown, out: number[] = []): number[] {
  if (typeof value === "number" && Number.isFinite(value)) out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => collectNumbers(v, out));
  else if (value && typeof value === "object") Object.values(value).forEach((v) => collectNumbers(v, out));
  return out;
}

/**
 * Returns the figures in `text` that cannot be derived from the facts.
 * Checked by unit: "1.66×" must be a ratio in the facts (±0.01), "27%" a share
 * or a ratio expressed as % over/under (±1), "249 hours" an hour total (±1).
 * Bare numbers (counts, sprint numbers) are not checked.
 */
export function unsupportedNumbers(text: string, facts: Facts): string[] {
  const nums = collectNumbers(facts);
  const near = (n: number, candidates: number[], tol: number) => candidates.some((a) => Math.abs(a - n) <= tol);
  const percents = nums.flatMap((v) => [v * 100, Math.abs(v - 1) * 100]);
  const bad: string[] = [];
  for (const m of text.matchAll(/(\d+(?:\.\d+)?)\s*(×|x\b|%|h\b|hours?\b)/g)) {
    const n = Number(m[1]);
    const unit = m[2];
    const ok =
      unit === "%" ? near(n, percents, 1) || [20, 80, 100].includes(n)
      : unit.startsWith("h") ? near(n, nums, 1) || n <= 16
      : near(n, nums, 0.011);
    if (!ok) bad.push(m[0]);
  }
  return bad;
}
