"use client";

import { useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Calculator, Clock, Crosshair, Code2, Lightbulb, ListChecks, Sparkles, Target, TrendingDown } from "lucide-react";
import { biggestMisses, calculate, groupBy, heatmap, sprintTrend, stats, type Dimension } from "../lib/analysis";
import { RETRO_AFTER_SPRINT } from "../lib/generate";
import type { Insights } from "../lib/insights";
import { TASK_TYPES, type Dataset, type Task, type TaskType } from "../lib/types";
import { AccuracyBars, BiasBars, DivergingLegend, EstimateScatter, Heatmap, SprintTrend, bucket, fmtH, fmtPct, fmtX } from "./charts";

// Set NEXT_PUBLIC_REPO_URL in Vercel to show the source links.
const REPO_URL = process.env.NEXT_PUBLIC_REPO_URL;

const TYPE_LABEL: Record<string, string> = { feature: "Feature", bug: "Bug", chore: "Chore", integration: "Integration", spike: "Spike" };
const DIMENSIONS: { id: Dimension; label: string }[] = [
  { id: "type", label: "Task type" },
  { id: "tag", label: "Tag" },
  { id: "assignee", label: "Person" },
  { id: "size", label: "Task size" },
];
const RISK_TAGS = ["legacy", "payments", "third-party", "hotfix"];

const typeLabel = (k: string) => TYPE_LABEL[k] ?? k;
const firstName = (n: string) => n.split(" ")[0];

export default function Dashboard({ data, insights }: { data: Dataset; insights: Insights }) {
  const { tasks } = data;
  const overall = useMemo(() => stats("all", tasks), [tasks]);
  const trend = useMemo(() => sprintTrend(tasks), [tasks]);
  const before = trend.filter((p) => p.sprint <= RETRO_AFTER_SPRINT);
  const after = trend.filter((p) => p.sprint > RETRO_AFTER_SPRINT);
  const accBefore = stats("b", tasks.filter((t) => t.sprint <= RETRO_AFTER_SPRINT));
  const accAfter = stats("a", tasks.filter((t) => t.sprint > RETRO_AFTER_SPRINT));

  const [dim, setDim] = useState<Dimension>("type");
  const groups = useMemo(() => groupBy(tasks, dim), [tasks, dim]);

  const [focusType, setFocusType] = useState<TaskType | "all">("all");
  const highlight = (t: Task) => focusType === "all" || t.type === focusType;

  const typesByFactor = groupBy(tasks, "type").map((g) => g.key);
  const peopleByFactor = groupBy(tasks, "assignee").map((g) => g.key);
  const cells = useMemo(() => heatmap(tasks, typesByFactor, peopleByFactor, (t) => t.type, (t) => t.assignee), [tasks]);

  const misses = biggestMisses(tasks, 8);

  return (
    <div className="page">
      <header className="top">
        <div className="brand">
          <span className="logo" aria-hidden><Crosshair size={20} /></span>
          <div>
            Estimate Lens
            <small>estimation accuracy for ClickUp teams</small>
          </div>
        </div>
        <div className="topMeta">
          <span className="chip">{data.source === "clickup" ? "Live ClickUp snapshot" : "Demo data"}</span>
          {REPO_URL && <a className="ghost" href={REPO_URL} target="_blank" rel="noreferrer"><Code2 size={15} /> Source</a>}
        </div>
      </header>

      <main className="content">
        {/* ---------- Hero ---------- */}
        <section className="hero">
          <div className="heroText">
            <p className="eyebrow">{data.team} · {data.workspace} · {tasks.length} closed tasks · {trend.length} sprints</p>
            <h1>
              Work takes <em>{fmtX(overall.factor)}</em> the estimate.
            </h1>
            <p className="lede">{insights.summary}</p>
          </div>
          <div className="hoursCompare" aria-label="Estimated versus tracked hours">
            <HoursBar label="Estimated" hours={overall.estimateHours} max={overall.trackedHours} kind="est" />
            <HoursBar label="Tracked" hours={overall.trackedHours} max={overall.trackedHours} kind="tracked" />
            <p>
              <strong>{fmtH(Math.round(overall.trackedHours - overall.estimateHours))}</strong> nobody planned for, about{" "}
              {Math.round((overall.trackedHours - overall.estimateHours) / 6)} person-days at 6 focused hours a day.
            </p>
          </div>
        </section>

        <section className="stats">
          <Stat icon={<Target size={16} />} label="Within ±20% of estimate" value={fmtPct(overall.accurateShare)} note={`${Math.round(overall.accurateShare * tasks.length)} of ${tasks.length} tasks`} />
          <Stat icon={<ArrowUpRight size={16} />} label="Took over 20% longer" value={fmtPct(overall.overrunShare)} note="the tasks that break sprint plans" tone="over" />
          <Stat icon={<Clock size={16} />} label="Safe planning factor (P80)" value={fmtX(overall.p80)} note="covers 4 of 5 tasks" />
          <Stat
            icon={<TrendingDown size={16} />}
            label="Since the estimation retro"
            value={`${fmtX(accBefore.factor)} → ${fmtX(accAfter.factor)}`}
            note={`accuracy ${fmtPct(accBefore.accurateShare)} → ${fmtPct(accAfter.accurateShare)}`}
            tone="good"
          />
        </section>

        {/* ---------- Scatter + AI brief ---------- */}
        <section className="split">
          <article className="card panel">
            <div className="panelHead">
              <div>
                <h2>Estimate vs actual, every task</h2>
                <p>Each dot is a closed task. On the diagonal the estimate was exact; the grey band is ±20%.</p>
              </div>
            </div>
            <div className="chips" role="group" aria-label="Highlight a task type">
              {(["all", ...TASK_TYPES] as const).map((t) => (
                <button key={t} className={focusType === t ? "on" : ""} onClick={() => setFocusType(t)} aria-pressed={focusType === t}>
                  {t === "all" ? "All types" : typeLabel(t)}
                </button>
              ))}
            </div>
            <EstimateScatter tasks={tasks} highlight={highlight} />
            <div className="legend">
              <span><i className="key dotKey d1" /> took over 20% longer</span>
              <span><i className="key dotKey d0" /> within ±20%</span>
              <span><i className="key dotKey d-1" /> finished over 20% early</span>
            </div>
          </article>

          <article className="card panel brief">
            <div className="panelHead">
              <div>
                <h2><Sparkles size={17} /> What the data says</h2>
                <p>
                  {insights.source === "gemini"
                    ? `Written by ${insights.model ?? "Gemini"} from the computed numbers, then saved, so the page makes no AI calls.`
                    : "Plain-language brief generated from the computed numbers."}
                </p>
              </div>
            </div>
            <ol className="findings">
              {insights.findings.map((f) => (
                <li key={f.title} className={f.tone}>
                  <h3>{f.title}</h3>
                  <p>{f.body}</p>
                  <p className="action"><Lightbulb size={14} /> {f.action}</p>
                </li>
              ))}
            </ol>
          </article>
        </section>

        {/* ---------- Bias by dimension + trend ---------- */}
        <section className="split even">
          <article className="card panel">
            <div className="panelHead">
              <div>
                <h2>Who and what overruns</h2>
                <p>Average tracked ÷ estimated time per group. Right of the 1× line means it took longer.</p>
              </div>
            </div>
            <div className="tabs" role="tablist">
              {DIMENSIONS.map((d) => (
                <button key={d.id} role="tab" aria-selected={dim === d.id} className={dim === d.id ? "on" : ""} onClick={() => setDim(d.id)}>
                  {d.label}
                </button>
              ))}
            </div>
            <BiasBars groups={groups} label={(k) => (dim === "type" ? typeLabel(k) : dim === "tag" ? `#${k}` : k)} />
            <DivergingLegend />
          </article>

          <article className="card panel">
            <div className="panelHead">
              <div>
                <h2>Trend over sprints</h2>
                <p>
                  Overrun fell from {fmtX(geo(before.map((p) => p.factor)))} to {fmtX(geo(after.map((p) => p.factor)))} after the retro
                  at the end of sprint {RETRO_AFTER_SPRINT}.
                </p>
              </div>
            </div>
            <SprintTrend points={trend} retroAfter={RETRO_AFTER_SPRINT} />
            <h3 className="subhead">Share of tasks within ±20%</h3>
            <AccuracyBars points={trend} retroAfter={RETRO_AFTER_SPRINT} />
          </article>
        </section>

        {/* ---------- Heatmap + rules ---------- */}
        <section className="split even">
          <article className="card panel">
            <div className="panelHead">
              <div>
                <h2>Task type × person</h2>
                <p>Where a habit and a kind of work meet. Cells with fewer than 3 tasks are left blank.</p>
              </div>
            </div>
            <div className="heatScroll"><Heatmap cells={cells} rows={typesByFactor} cols={peopleByFactor} rowLabel={typeLabel} colLabel={firstName} /></div>
            <DivergingLegend />
          </article>

          <article className="card panel">
            <div className="panelHead">
              <div>
                <h2><ListChecks size={17} /> Correction rules</h2>
                <p>Multiply a raw estimate to get the likely time, then add the buffer to cover 4 of 5 tasks.</p>
              </div>
            </div>
            <div className="tableWrap">
              <table className="rules">
                <thead>
                  <tr><th>Task type</th><th>Multiply by</th><th>+ Buffer</th><th>Why</th></tr>
                </thead>
                <tbody>
                  {insights.rules.map((r) => (
                    <tr key={r.key}>
                      <td><span className={`typeDot b${bucket(r.multiplier)}`} />{typeLabel(r.key)}</td>
                      <td className="num">{fmtX(r.multiplier)}</td>
                      <td className="num">+{fmtPct(r.buffer)}</td>
                      <td className="muted">{r.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </article>
        </section>

        {/* ---------- Calculator ---------- */}
        <EstimateCalculator tasks={tasks} people={data.people} />

        {/* ---------- Misses ---------- */}
        <section className="card panel">
          <div className="panelHead">
            <div>
              <h2>Biggest misses</h2>
              <p>The tasks that overran by the most hours. Worth a look in the next retro.</p>
            </div>
          </div>
          <div className="tableWrap missTable">
            <table>
              <thead>
                <tr><th>Task</th><th>Type</th><th>Owner</th><th>Sprint</th><th className="num">Estimate</th><th className="num">Tracked</th><th className="num">Over</th></tr>
              </thead>
              <tbody>
                {misses.map(({ task, ratio, overHours }) => (
                  <tr key={task.id}>
                    <td>
                      {task.url ? <a href={task.url} target="_blank" rel="noreferrer">{task.name}</a> : task.name}
                      <small>{task.tags.map((t) => `#${t}`).join(" ")}</small>
                    </td>
                    <td>{typeLabel(task.type)}</td>
                    <td>{task.assignee}</td>
                    <td>{task.sprint}</td>
                    <td className="num">{fmtH(task.estimateHours)}</td>
                    <td className="num">{fmtH(task.trackedHours)}</td>
                    <td className="num over">+{fmtH(overHours)} <small>{fmtX(ratio)}</small></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="missCards">
            {misses.map(({ task, ratio, overHours }) => (
              <li key={task.id}>
                <div className="missTop">
                  <strong>{task.name}</strong>
                  <span className="over">+{fmtH(overHours)}</span>
                </div>
                <small>
                  {typeLabel(task.type)} · {task.assignee} · Sprint {task.sprint}
                </small>
                <small>
                  {fmtH(task.estimateHours)} estimated → {fmtH(task.trackedHours)} tracked ({fmtX(ratio)})
                </small>
              </li>
            ))}
          </ul>
        </section>

        <footer className="foot">
          <p>
            {data.source === "clickup"
              ? "Data: a snapshot of closed tasks pulled from a ClickUp workspace through the ClickUp API."
              : "Data: a synthetic, fictional ClickUp team generated with a fixed seed; people and product are made up. The same 132 tasks live in a ClickUp workspace, and importing them through the ClickUp API reproduces this dataset exactly."}{" "}
            Time is ClickUp&apos;s time estimate vs tracked time. Averages are geometric means of tracked ÷ estimated.
          </p>
          {REPO_URL && <a href={REPO_URL} target="_blank" rel="noreferrer">How it works →</a>}
        </footer>
      </main>
    </div>
  );
}

const geo = (v: number[]) => Math.exp(v.reduce((s, x) => s + Math.log(x), 0) / v.length);

function Stat({ icon, label, value, note, tone }: { icon: React.ReactNode; label: string; value: string; note: string; tone?: "over" | "good" }) {
  return (
    <div className={`card stat ${tone ?? ""}`}>
      <div>{icon} {label}</div>
      <strong>{value}</strong>
      <small>{note}</small>
    </div>
  );
}

function HoursBar({ label, hours, max, kind }: { label: string; hours: number; max: number; kind: "est" | "tracked" }) {
  return (
    <div className="hoursRow">
      <span>{label}</span>
      <span className="hoursTrack"><span className={`hoursFill ${kind}`} style={{ width: `${(hours / max) * 100}%` }} /></span>
      <strong>{fmtH(Math.round(hours))}</strong>
    </div>
  );
}

// ---------- Calculator ----------

function EstimateCalculator({ tasks, people }: { tasks: Task[]; people: string[] }) {
  const [hours, setHours] = useState(8);
  const [type, setType] = useState<TaskType>("integration");
  const [person, setPerson] = useState<string>("");
  const [tags, setTags] = useState<string[]>(["legacy"]);
  const recent = tasks.filter((t) => t.sprint > RETRO_AFTER_SPRINT);
  const result = calculate(recent, { hours, type, assignee: person || undefined, tags }, tasks);
  const max = Math.max(result.safe, hours) * 1.08;

  const toggleTag = (t: string) => setTags((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]));

  return (
    <section className="card panel calc">
      <div className="panelHead">
        <div>
          <h2><Calculator size={17} /> Estimate calculator</h2>
          <p>Enter a raw estimate. The bias comes from sprints {RETRO_AFTER_SPRINT + 1}–{RETRO_AFTER_SPRINT + 4}, so it reflects how the team estimates now; the safe figure uses the spread across all sprints.</p>
        </div>
      </div>
      <div className="calcGrid">
        <div className="calcInputs">
          <label className="field">
            <span>Raw estimate: <strong>{fmtH(hours)}</strong></span>
            <input type="range" min={1} max={40} step={1} value={hours} onChange={(e) => setHours(Number(e.target.value))} aria-label="Raw estimate in hours" />
          </label>
          <div className="field">
            <span>Task type</span>
            <div className="chips">
              {TASK_TYPES.map((t) => (
                <button key={t} className={type === t ? "on" : ""} aria-pressed={type === t} onClick={() => setType(t)}>{typeLabel(t)}</button>
              ))}
            </div>
          </div>
          <div className="field">
            <span>Owner (optional)</span>
            <div className="chips">
              <button className={person === "" ? "on" : ""} aria-pressed={person === ""} onClick={() => setPerson("")}>Not assigned</button>
              {people.map((p) => (
                <button key={p} className={person === p ? "on" : ""} aria-pressed={person === p} onClick={() => setPerson(p)}>{firstName(p)}</button>
              ))}
            </div>
          </div>
          <div className="field">
            <span>Risk tags</span>
            <div className="chips">
              {RISK_TAGS.map((t) => (
                <button key={t} className={tags.includes(t) ? "on" : ""} aria-pressed={tags.includes(t)} onClick={() => toggleTag(t)}>#{t}</button>
              ))}
            </div>
          </div>
        </div>

        <div className="calcResult" aria-live="polite">
          <div className="resultNumbers">
            <div><small>Likely (P50)</small><strong>{fmtH(round1(result.expected))}</strong></div>
            <div className="safe"><small>Commit to (P80)</small><strong>{fmtH(round1(result.safe))}</strong></div>
          </div>
          <div className="ruler">
            <RulerBar label="Your estimate" value={hours} max={max} kind="est" />
            <RulerBar label="Likely" value={result.expected} max={max} kind="likely" />
            <RulerBar label="Safe" value={result.safe} max={max} kind="safe" />
          </div>
          <ul className="steps">
            {result.steps.map((s) => (
              <li key={s.label}>
                <span>{s.label}</span>
                <span className={s.factor > 1.02 ? "over" : s.factor < 0.98 ? "early" : ""}>
                  {s.factor >= 1 ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />} {fmtX(s.factor)}
                </span>
              </li>
            ))}
            <li className="total"><span>Combined multiplier</span><span>{fmtX(result.multiplier)}</span></li>
          </ul>
        </div>
      </div>
    </section>
  );
}

const round1 = (v: number) => Math.round(v * 2) / 2;

function RulerBar({ label, value, max, kind }: { label: string; value: number; max: number; kind: string }) {
  return (
    <div className="rulerRow">
      <span>{label}</span>
      <span className="hoursTrack"><span className={`hoursFill ${kind}`} style={{ width: `${(value / max) * 100}%` }} /></span>
      <strong>{fmtH(round1(value))}</strong>
    </div>
  );
}
