// Estimation accuracy analysis. Pure functions, no I/O.
//
// The core measure is the overrun ratio: tracked time / estimated time.
// Ratios are averaged in log space (geometric mean), so a task that took
// twice as long and one that took half as long cancel out instead of
// skewing the average upwards.

import type { Task, TaskType } from "./types";

export type Dimension = "type" | "tag" | "assignee" | "size";

export const ACCURATE_BAND = 0.2; // within +/-20% of the estimate counts as accurate

export interface GroupStats {
  key: string;
  count: number;
  factor: number; // geometric mean of tracked / estimate
  median: number;
  p80: number;
  spread: number; // p80 / p20, how unpredictable the group is
  estimateHours: number;
  trackedHours: number;
  accurateShare: number;
  overrunShare: number;
}

export const ratio = (t: Task) => t.trackedHours / t.estimateHours;

export function quantile(sorted: number[], q: number) {
  if (sorted.length === 0) return NaN;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function geoMean(values: number[]) {
  return Math.exp(values.reduce((s, v) => s + Math.log(v), 0) / values.length);
}

export function sizeBucket(hours: number) {
  if (hours <= 2) return "Small (≤2h)";
  if (hours <= 8) return "Medium (3–8h)";
  return "Large (12h+)";
}

export function stats(key: string, tasks: Task[]): GroupStats {
  const ratios = tasks.map(ratio).sort((a, b) => a - b);
  const p20 = quantile(ratios, 0.2);
  const p80 = quantile(ratios, 0.8);
  return {
    key,
    count: tasks.length,
    factor: geoMean(ratios),
    median: quantile(ratios, 0.5),
    p80,
    spread: p80 / p20,
    estimateHours: tasks.reduce((s, t) => s + t.estimateHours, 0),
    trackedHours: tasks.reduce((s, t) => s + t.trackedHours, 0),
    accurateShare: ratios.filter((r) => Math.abs(r - 1) <= ACCURATE_BAND).length / ratios.length,
    overrunShare: ratios.filter((r) => r > 1 + ACCURATE_BAND).length / ratios.length,
  };
}

function keysOf(task: Task, dim: Dimension): string[] {
  switch (dim) {
    case "type":
      return [task.type];
    case "tag":
      return task.tags;
    case "assignee":
      return [task.assignee];
    case "size":
      return [sizeBucket(task.estimateHours)];
  }
}

export function groupBy(tasks: Task[], dim: Dimension, minCount = 5): GroupStats[] {
  const groups = new Map<string, Task[]>();
  for (const t of tasks) for (const k of keysOf(t, dim)) groups.set(k, [...(groups.get(k) ?? []), t]);
  return [...groups.entries()]
    .filter(([, list]) => list.length >= minCount)
    .map(([k, list]) => stats(k, list))
    .sort((a, b) => b.factor - a.factor);
}

export interface SprintPoint extends GroupStats {
  sprint: number;
}

export function sprintTrend(tasks: Task[]): SprintPoint[] {
  const sprints = [...new Set(tasks.map((t) => t.sprint))].sort((a, b) => a - b);
  return sprints.map((s) => ({ sprint: s, ...stats(`Sprint ${s}`, tasks.filter((t) => t.sprint === s)) }));
}

export interface Miss {
  task: Task;
  ratio: number;
  overHours: number;
}

export function biggestMisses(tasks: Task[], limit = 8): Miss[] {
  return tasks
    .map((task) => ({ task, ratio: ratio(task), overHours: task.trackedHours - task.estimateHours }))
    .sort((a, b) => b.overHours - a.overHours)
    .slice(0, limit);
}

export interface HeatCell {
  row: string;
  col: string;
  count: number;
  factor: number | null;
}

export function heatmap(tasks: Task[], rows: string[], cols: string[], rowOf: (t: Task) => string, colOf: (t: Task) => string, minCount = 3): HeatCell[] {
  const cells: HeatCell[] = [];
  for (const row of rows)
    for (const col of cols) {
      const list = tasks.filter((t) => rowOf(t) === row && colOf(t) === col);
      cells.push({ row, col, count: list.length, factor: list.length >= minCount ? geoMean(list.map(ratio)) : null });
    }
  return cells;
}

// ----- Recommendations -----

const roundTo = (v: number, step: number) => Number((Math.round(v / step) * step).toFixed(2));

export interface Recommendation {
  key: string;
  count: number;
  multiplier: number; // apply to a raw estimate to get the expected (P50) time
  buffer: number; // extra share on top of the multiplier to reach P80
}

/** Correction factor = median overrun; buffer = distance from median to P80. */
export function recommend(group: GroupStats): Recommendation {
  const multiplier = Math.max(0.5, roundTo(group.median, 0.05));
  const buffer = Math.max(0, roundTo(group.p80 / group.median - 1, 0.05));
  return { key: group.key, count: group.count, multiplier, buffer };
}

// ----- Estimate calculator -----

export interface CalculatorInput {
  hours: number;
  type: TaskType;
  assignee?: string;
  tags?: string[];
}

export interface CalculatorResult {
  expected: number; // P50
  safe: number; // P80
  multiplier: number;
  steps: { label: string; factor: number }[];
}

/**
 * Combines the task-type correction with smaller, shrunk adjustments for the
 * person and risky tags. Shrinkage (n / (n + 20)) keeps groups with few tasks
 * from swinging the result.
 *
 * `tasks` is the recent work the bias is read from (e.g. sprints after the
 * retro), so the calculator reflects how the team estimates now. `history`
 * (all tasks) supplies the spread for the safe (P80) figure, because a handful
 * of recent tasks cannot say how unpredictable a task type is, and stands in
 * for the type's bias when fewer than MIN_RECENT recent tasks exist.
 */
const MIN_RECENT = 6;

export function calculate(tasks: Task[], input: CalculatorInput, history: Task[] = tasks): CalculatorResult {
  const overall = geoMean(tasks.map(ratio));
  const recentType = tasks.filter((t) => t.type === input.type);
  const historyType = history.filter((t) => t.type === input.type);
  const biasSource = recentType.length >= MIN_RECENT ? recentType : historyType.length ? historyType : tasks;
  const typeStats = stats(input.type, biasSource);
  const spreadStats = stats(input.type, historyType.length >= MIN_RECENT ? historyType : history);
  const steps = [{ label: `${input.type} tasks`, factor: typeStats.median }];

  const shrink = (subset: Task[]) => {
    if (subset.length === 0) return 1;
    const rel = geoMean(subset.map(ratio)) / overall;
    const w = subset.length / (subset.length + 20);
    return Math.exp(Math.log(rel) * w);
  };

  if (input.assignee) {
    const f = shrink(tasks.filter((t) => t.assignee === input.assignee));
    steps.push({ label: input.assignee, factor: f });
  }
  for (const tag of input.tags ?? []) {
    const f = shrink(tasks.filter((t) => t.tags.includes(tag)));
    steps.push({ label: `#${tag}`, factor: f });
  }

  const multiplier = steps.reduce((m, s) => m * s.factor, 1);
  const expected = input.hours * multiplier;
  const safe = expected * Math.max(1, spreadStats.p80 / spreadStats.median);
  return { expected, safe, multiplier, steps };
}
