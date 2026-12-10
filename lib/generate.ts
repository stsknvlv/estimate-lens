// Deterministic generator for the synthetic demo dataset.
//
// The team, product and people are fictional. The data has planted, realistic
// estimation patterns so the analysis has something true to find:
//  - integrations with third-party services overrun the most and vary the most;
//  - bugs in legacy code take much longer than estimated;
//  - chores are padded (finished early);
//  - large tasks (16h+) overrun more than small ones;
//  - each person has their own bias (a cautious senior, an optimistic junior);
//  - after an estimation retro at the end of sprint 4 the bias and noise shrink.
//
// See generateDataset() at the bottom for how the current demo is built.

import type { Dataset, Sprint, Task, TaskType } from "./types";

export const DEMO_TEAM = "Pocketly Mobile";
export const DEMO_WORKSPACE = "Pocketly (demo workspace)";
export const RETRO_AFTER_SPRINT = 4;

export const PEOPLE: Record<string, { bias: number; mix: Partial<Record<TaskType, number>> }> = {
  "Maya Chen": { bias: 0.74, mix: { feature: 1.2, integration: 1.3 } },
  "Leo Park": { bias: 1.42, mix: { bug: 1.4, chore: 1.3, integration: 0.4 } },
  "Priya Nair": { bias: 1.04, mix: { feature: 1.3, spike: 1.2 } },
  "Tomás Silva": { bias: 1.16, mix: { bug: 1.5, chore: 1.1 } },
  "Anna Kowalski": { bias: 0.98, mix: { feature: 1.4, spike: 1.1 } },
  "Jonah Reed": { bias: 1.2, mix: { integration: 2.2, feature: 0.8 } },
};

const TYPE_WEIGHT: Record<TaskType, number> = { feature: 0.38, bug: 0.27, chore: 0.15, integration: 0.1, spike: 0.1 };
const TYPE_BIAS: Record<TaskType, number> = { feature: 1.22, bug: 1.18, chore: 0.64, integration: 1.8, spike: 1.0 };
const TYPE_NOISE: Record<TaskType, number> = { feature: 0.22, bug: 0.3, chore: 0.18, integration: 0.36, spike: 0.12 };
const TAG_BIAS: Record<string, number> = { legacy: 1.38, payments: 1.18, "app-store": 1.12 };

const ESTIMATES: Record<TaskType, number[]> = {
  feature: [2, 3, 4, 4, 6, 8, 8, 12, 16, 24],
  bug: [0.5, 1, 1, 2, 2, 3, 4, 6, 8],
  chore: [0.5, 1, 1, 2, 2, 3, 4],
  integration: [4, 6, 8, 8, 12, 16, 24],
  spike: [2, 4, 4, 6, 8],
};

const REPEAT_SUFFIXES = [" (Android)", " (iOS)", ": edge cases", ": follow-up", ": tablet layout", ": error handling", ": analytics events", ": QA fixes"];

const AREAS = ["budgets", "transactions", "onboarding", "settings", "insights", "notifications", "accounts", "goals"];

const NAMES: Record<TaskType, string[]> = {
  feature: [
    "Add recurring budget templates", "Show spending forecast on {area} screen", "Split a transaction between categories",
    "Dark mode for {area}", "Export {area} to CSV", "Shared budgets for households", "Savings goal progress widget",
    "Search and filter in {area}", "Biometric unlock", "Custom categories with icons", "Monthly summary push digest",
    "Undo for deleted transactions", "Multi-currency totals in {area}", "Bill reminders", "Home screen widget for {area}",
    "Tag transactions in bulk", "Pin favourite categories", "Weekly spending report email", "Edit history for {area}",
    "In-app feedback form", "Onboarding checklist", "Round-up savings rule", "Calendar view of upcoming bills",
  ],
  bug: [
    "Crash when opening {area} offline", "Totals off by one cent in {area}", "Wrong currency symbol after locale change",
    "Duplicate transactions after sync", "Keyboard covers amount field on small screens", "Push notification opens wrong screen",
    "Chart labels overlap on {area}", "Session expires during long edit", "Date picker ignores first day of week",
    "Pull-to-refresh spinner never stops", "Category colours reset after update", "Rounding error in yearly totals",
    "Widget shows stale balance", "Back button loses filter state in {area}", "Race condition in {area} cache",
    "Memory leak on {area} list scroll", "Timezone shift on imported transactions", "Empty state flickers on {area}",
  ],
  chore: [
    "Upgrade React Native to latest minor", "Bump analytics SDK", "Clean up feature flags for {area}", "Rename {area} API fields",
    "Add unit tests for {area} reducer", "Update App Store screenshots", "Rotate signing certificates", "Remove dead code in {area}",
    "Update privacy labels", "Refresh design tokens", "Tidy lint warnings in {area}", "Update third-party licences page",
  ],
  integration: [
    "Connect Plaid sandbox for bank sync", "Stripe billing for premium plan", "Open Banking consent flow (EU)",
    "Sync with Google Calendar for bill dates", "Import from Mint CSV", "Apple Pay transaction import",
    "Webhook handler for bank feed updates", "Crash reporting via Sentry", "Feature flags via LaunchDarkly",
    "Currency rates provider switch", "SSO with Apple and Google",
  ],
  spike: [
    "Spike: offline-first storage options", "Spike: on-device categorisation model", "Spike: charting library comparison",
    "Spike: background sync limits on iOS", "Spike: accessibility audit of {area}", "Spike: reduce cold start time",
    "Spike: encrypted local backup",
  ],
};

// Small, fast, seedable PRNG so the dataset is identical on every run.
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rand: () => number) {
  const u = Math.max(rand(), 1e-9);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
}

function pickWeighted<T extends string>(rand: () => number, weights: Record<T, number>): T {
  const entries = Object.entries(weights) as [T, number][];
  let r = rand() * entries.reduce((s, [, w]) => s + w, 0);
  for (const [key, w] of entries) {
    r -= w;
    if (r <= 0) return key;
  }
  return entries[entries.length - 1][0];
}

const pick = <T,>(rand: () => number, items: T[]) => items[Math.floor(rand() * items.length)];
const roundQuarter = (h: number) => Math.max(0.25, Math.round(h * 4) / 4);
const isoDate = (d: Date) => d.toISOString().slice(0, 10);

export function buildSprints(count = 8, firstStart = "2026-08-17", weeks = 2): Sprint[] {
  return Array.from({ length: count }, (_, i) => {
    const start = new Date(`${firstStart}T00:00:00Z`);
    start.setUTCDate(start.getUTCDate() + i * 7 * weeks);
    const end = new Date(start);
    end.setUTCDate(end.getUTCDate() + 7 * (weeks - 1) + 4); // closes on the Friday of its last week
    return { number: i + 1, name: `Sprint ${i + 1}`, start: isoDate(start), end: isoDate(end) };
  });
}

function tagsFor(rand: () => number, type: TaskType, name: string): string[] {
  const tags = new Set<string>();
  if (/payment|stripe|billing|premium|apple pay/i.test(name)) tags.add("payments");
  if (/app store|privacy labels|signing/i.test(name)) tags.add("app-store");
  if (type === "bug" && rand() < 0.4) tags.add("legacy");
  if (type === "chore" && rand() < 0.25) tags.add("legacy");
  if (type === "integration") tags.add("third-party");
  if (/screen|dark mode|widget|chart|keyboard|colours|empty state|view/i.test(name)) tags.add("ui");
  if (/sync|api|webhook|cache|session|import/i.test(name)) tags.add("api");
  if (type === "bug" && rand() < 0.12) tags.add("hotfix");
  if (tags.size === 0) tags.add(rand() < 0.5 ? "ui" : "api");
  return [...tags].sort();
}

function clickupId(rand: () => number) {
  return "86c" + Array.from({ length: 6 }, () => "0123456789abcdefghijklmnopqrstuvwxyz"[Math.floor(rand() * 36)]).join("");
}

/**
 * Version 1 of the generator: 300 tasks in eight two-week sprints. FROZEN.
 *
 * The first POOL_SIZE tasks of this output were pushed to ClickUp with their
 * time entries. ClickUp's free plan caps time tracking and then locks time
 * entries, so the tracked hours in ClickUp can no longer change. The current
 * demo (generateDataset below) reuses that work: same task names, types,
 * topical tags and tracked hours. Do not change this function or the
 * constants it reads, or the demo and the ClickUp workspace drift apart.
 */
export function generateWorkPool(seed = 20260817, taskCount = 300): Dataset {
  const rand = mulberry32(seed);
  const sprints = buildSprints();
  const people = Object.keys(PEOPLE);
  const tasks: Task[] = [];
  const usedNames = new Map<string, number>();

  for (let i = 0; i < taskCount; i++) {
    const sprint = sprints[Math.min(sprints.length - 1, Math.floor((i / taskCount) * sprints.length))];
    const type = pickWeighted(rand, TYPE_WEIGHT);
    const assignee = pickWeighted(
      rand,
      Object.fromEntries(people.map((p) => [p, PEOPLE[p].mix[type] ?? 1])) as Record<string, number>,
    );

    let name = pick(rand, NAMES[type]).replace("{area}", pick(rand, AREAS));
    const seen = usedNames.get(name) ?? 0;
    usedNames.set(name, seen + 1);
    if (seen > 0) name = `${name}${REPEAT_SUFFIXES[(seen - 1) % REPEAT_SUFFIXES.length]}`;

    const tags = tagsFor(rand, type, name);
    const estimateHours = pick(rand, ESTIMATES[type]);

    // Systematic part of the overrun: type x person x tags x size.
    let systematic = TYPE_BIAS[type] * PEOPLE[assignee].bias;
    for (const t of tags) systematic *= TAG_BIAS[t] ?? 1;
    if (estimateHours >= 16) systematic *= 1.2;
    else if (estimateHours <= 2) systematic *= 0.95;

    // The retro after sprint 4 shrinks the systematic bias (in log space).
    if (sprint.number > RETRO_AFTER_SPRINT) systematic = Math.exp(Math.log(systematic) * 0.4);

    // Re-estimating in planning after the retro also makes estimates less noisy.
    const noise = TYPE_NOISE[type] * (sprint.number > RETRO_AFTER_SPRINT ? 0.7 : 1);
    let ratio = systematic * Math.exp(gaussian(rand) * noise);
    if (type === "spike") ratio = Math.min(ratio, 1.15); // spikes are time-boxed
    if (type !== "spike" && rand() < 0.03) ratio *= 2.3; // the occasional blocked task

    const closed = new Date(`${sprint.start}T00:00:00Z`);
    closed.setUTCDate(closed.getUTCDate() + 2 + Math.floor(rand() * 10));

    const id = clickupId(rand);
    tasks.push({
      id,
      name,
      type,
      tags,
      assignee,
      sprint: sprint.number,
      estimateHours,
      trackedHours: roundQuarter(estimateHours * ratio),
      dateClosed: isoDate(closed),
    });
  }

  return {
    source: "synthetic",
    team: DEMO_TEAM,
    workspace: DEMO_WORKSPACE,
    generatedAt: "2026-12-10",
    sprints,
    people,
    tasks,
  };
}

// ---------------------------------------------------------------------------
// Current demo dataset
// ---------------------------------------------------------------------------

/** Tasks of the frozen pool that have a ClickUp time entry. */
export const POOL_SIZE = 132;

/** Estimates people actually give: a rough, Fibonacci-like scale. */
const ESTIMATE_SCALE = [0.5, 1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24, 32];

function snapEstimate(hours: number) {
  return ESTIMATE_SCALE.reduce((best, v) => (Math.abs(Math.log(v / hours)) < Math.abs(Math.log(best / hours)) ? v : best));
}

/**
 * The demo team: 132 closed tasks over eight one-week sprints.
 *
 * The work itself (name, type, topical tags, tracked hours) comes from the
 * frozen pool. This step decides who did each task, in which sprint, and what
 * they estimated, and that is where the patterns are planted: the estimate is
 * the tracked time divided by a planted overrun ratio, snapped to the scale
 * people really use.
 */
export function generateDataset(seed = 20261012): Dataset {
  const rand = mulberry32(seed);
  const pool = generateWorkPool().tasks.slice(0, POOL_SIZE);
  const sprints = buildSprints(8, "2026-08-17", 1);
  const people = Object.keys(PEOPLE);

  // Deterministic shuffle so each sprint gets a realistic mix of work.
  const order = pool.map((t, i) => ({ t, k: rand(), i })).sort((a, b) => a.k - b.k);

  const tasks: Task[] = order.map(({ t }, i) => {
    const sprint = sprints[Math.floor((i / pool.length) * sprints.length)];
    const assignee = pickWeighted(
      rand,
      Object.fromEntries(people.map((p) => [p, PEOPLE[p].mix[t.type] ?? 1])) as Record<string, number>,
    );

    let systematic = TYPE_BIAS[t.type] * PEOPLE[assignee].bias;
    for (const tag of t.tags) systematic *= TAG_BIAS[tag] ?? 1;
    if (sprint.number > RETRO_AFTER_SPRINT) systematic = Math.exp(Math.log(systematic) * 0.4);

    const noise = TYPE_NOISE[t.type] * (sprint.number > RETRO_AFTER_SPRINT ? 0.7 : 1);
    let ratio = systematic * Math.exp(gaussian(rand) * noise);
    if (t.type !== "spike" && rand() < 0.03) ratio *= 2.3; // the occasional blocked task
    // Big work is underestimated more: anything estimated at 12h+ hides extra scope.
    const bigBoost = sprint.number > RETRO_AFTER_SPRINT ? 1.2 : 1.45;
    if (t.type !== "spike" && t.trackedHours / (ratio * bigBoost) >= 11) ratio *= bigBoost;

    let estimateHours = snapEstimate(t.trackedHours / ratio);
    // Spikes are time-boxed: nobody runs far past the box.
    while (t.type === "spike" && t.trackedHours / estimateHours > 1.15 && estimateHours < 32) {
      estimateHours = ESTIMATE_SCALE[ESTIMATE_SCALE.indexOf(estimateHours) + 1];
    }

    const closed = new Date(`${sprint.start}T00:00:00Z`);
    closed.setUTCDate(closed.getUTCDate() + Math.floor(rand() * 5));
    return { ...t, assignee, sprint: sprint.number, estimateHours, dateClosed: isoDate(closed) };
  });

  return {
    source: "synthetic",
    team: DEMO_TEAM,
    workspace: DEMO_WORKSPACE,
    generatedAt: "2026-12-10",
    sprints,
    people,
    tasks: tasks.sort((a, b) => a.sprint - b.sprint || a.dateClosed.localeCompare(b.dateClosed)),
  };
}
