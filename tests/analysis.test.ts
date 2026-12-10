import { test } from "node:test";
import assert from "node:assert/strict";
import { biggestMisses, calculate, geoMean, groupBy, quantile, recommend, sprintTrend, stats } from "../lib/analysis";
import { generateDataset } from "../lib/generate";
import type { Task } from "../lib/types";

const task = (over: Partial<Task>): Task => ({
  id: "x", name: "t", type: "feature", tags: [], assignee: "A", sprint: 1,
  estimateHours: 4, trackedHours: 4, dateClosed: "2026-08-20", ...over,
});

test("geometric mean cancels a 2x overrun against a 2x underrun", () => {
  assert.equal(geoMean([2, 0.5]).toFixed(6), "1.000000");
});

test("quantile interpolates between neighbours", () => {
  assert.equal(quantile([1, 2, 3, 4], 0.5), 2.5);
});

test("stats counts accurate and overrun shares with a +/-20% band", () => {
  const s = stats("g", [task({ trackedHours: 4 }), task({ trackedHours: 4.8 }), task({ trackedHours: 6 }), task({ trackedHours: 2 })]);
  assert.equal(s.accurateShare, 0.5);
  assert.equal(s.overrunShare, 0.25);
});

test("recommend rounds the multiplier to 0.05 and never returns a negative buffer", () => {
  const r = recommend({ key: "k", count: 10, factor: 1.3, median: 1.33, p80: 1.33, spread: 1, estimateHours: 0, trackedHours: 0, accurateShare: 0, overrunShare: 0 });
  assert.equal(r.multiplier, 1.35);
  assert.equal(r.buffer, 0);
});

test("the demo generator is deterministic", () => {
  assert.deepEqual(generateDataset(), generateDataset());
});

test("the analysis finds the patterns planted in the demo data", () => {
  const { tasks } = generateDataset();
  const byType = groupBy(tasks, "type");
  assert.equal(byType[0].key, "integration", "integrations overrun the most");
  assert.ok(byType.find((g) => g.key === "chore")!.factor < 1, "chores are padded");
  assert.ok(groupBy(tasks, "tag").find((g) => g.key === "legacy")!.factor > 1.3, "legacy work overruns");

  const trend = sprintTrend(tasks);
  const before = geoMean(trend.slice(0, 4).map((s) => s.factor));
  const after = geoMean(trend.slice(4).map((s) => s.factor));
  assert.ok(after < before, "estimates improve after the retro");
});

test("biggest misses are sorted by hours over the estimate", () => {
  const misses = biggestMisses(generateDataset().tasks, 5);
  for (let i = 1; i < misses.length; i++) assert.ok(misses[i - 1].overHours >= misses[i].overHours);
});

test("calculator gives a P80 above P50 and grows for risky inputs", () => {
  const { tasks } = generateDataset();
  const base = calculate(tasks, { hours: 8, type: "chore" });
  const risky = calculate(tasks, { hours: 8, type: "integration", tags: ["legacy"] });
  assert.ok(base.safe >= base.expected);
  assert.ok(risky.expected > base.expected);
});

test("the demo keeps the tracked hours already locked in ClickUp", async () => {
  const { generateWorkPool, POOL_SIZE } = await import("../lib/generate");
  const pool = new Map(generateWorkPool().tasks.slice(0, POOL_SIZE).map((t) => [t.id, t]));
  const { tasks } = generateDataset();
  assert.equal(tasks.length, POOL_SIZE);
  for (const t of tasks) {
    const p = pool.get(t.id)!;
    assert.equal(t.trackedHours, p.trackedHours);
    assert.equal(t.name, p.name);
    assert.equal(t.type, p.type);
  }
});

test("the number guard rejects figures that are not in the facts", async () => {
  const { buildFacts, unsupportedNumbers } = await import("../lib/insights");
  const facts = buildFacts(generateDataset());
  const integration = facts.byType.find((g) => g.key === "integration")!;
  assert.deepEqual(unsupportedNumbers(`Integration took ${integration.factor.toFixed(2)}× the estimate`, facts), []);
  assert.deepEqual(unsupportedNumbers("Integration took 7.77× the estimate and ran 444% over", facts), ["7.77×", "444%"]);
});
