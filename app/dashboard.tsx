"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, Calculator, Code2, Crosshair, Info, Lightbulb, Sparkles, Target } from "lucide-react";
import { biggestMisses, calculate, groupBy, heatmap, sprintTrend, stats, type Dimension } from "../lib/analysis";
import AskClaude from "./ask";
import LiveUpdates from "./live-updates";
import { addPercent } from "../lib/format";
import { RETRO_AFTER_SPRINT } from "../lib/generate";
import type { Insights } from "../lib/insights";
import { TASK_TYPES, type Dataset, type Task, type TaskType } from "../lib/types";
import { AccuracyBars, BiasBars, DivergingLegend, EstimateScatter, Heatmap, SprintTrend, bucket, fmtDelta, fmtH, fmtPct, tookPhrase } from "./charts";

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
const round1 = (v: number) => Math.round(v * 2) / 2;
const geo = (v: number[]) => Math.exp(v.reduce((s, x) => s + Math.log(x), 0) / v.length);

function View({ data, insights, tool, switcher }: { data: Dataset; insights: Insights; tool: "ClickUp" | "Jira"; switcher: ReactNode }) {
  const { tasks } = data;
  const noun = tool === "Jira" ? "issue" : "task";
  const overall = useMemo(() => stats("all", tasks), [tasks]);
  const trend = useMemo(() => sprintTrend(tasks), [tasks]);
  const before = stats("before", tasks.filter((t) => t.sprint <= RETRO_AFTER_SPRINT));
  const after = stats("after", tasks.filter((t) => t.sprint > RETRO_AFTER_SPRINT));

  const [dim, setDim] = useState<Dimension>("type");
  const groups = useMemo(() => groupBy(tasks, dim), [tasks, dim]);

  const [focusType, setFocusType] = useState<TaskType | "all">("all");
  const highlight = (t: Task) => focusType === "all" || t.type === focusType;

  const typesByFactor = groupBy(tasks, "type").map((g) => g.key);
  const peopleByFactor = groupBy(tasks, "assignee").map((g) => g.key);
  const cells = useMemo(() => heatmap(tasks, typesByFactor, peopleByFactor, (t) => t.type, (t) => t.assignee), [tasks]);

  const misses = biggestMisses(tasks, 8);
  const overPct = Math.round((overall.factor - 1) * 100);
  const unplanned = Math.round(overall.trackedHours - overall.estimateHours);

  // "Three things to know": the worst task type, the riskiest tag, and the trend.
  const worstType = groupBy(tasks, "type")[0];
  const worstTag = groupBy(tasks, "tag", 8).find((g) => g.key === "legacy") ?? groupBy(tasks, "tag", 8).find((g) => g.count !== worstType.count);
  // The advice uses the same figure as the headline number on each card, so the two never disagree.
  const typeAdd = addPercent(worstType.factor);
  const tagAdd = worstTag ? addPercent(worstTag.factor) : 0;

  return (
    <div className="page">
      <header className="top">
        <div className="brand">
          <span className="logo" aria-hidden><Crosshair size={20} /></span>
          <div>
            Estimate Lens
            <small>how long tasks really take vs. how long you said</small>
          </div>
        </div>
        <div className="topMeta">
          {switcher}
          {REPO_URL && <a className="ghost" href={REPO_URL} target="_blank" rel="noreferrer"><Code2 size={15} /> Source</a>}
        </div>
      </header>

      <main className="content">
        <section className="card brief" aria-label="In plain words">
          <div><span>What it is</span><p>It compares the time your team planned for past tasks with the time they really took.</p></div>
          <div><span>Why use it</span><p>People usually guess too low. This shows by how much, and for which kinds of work.</p></div>
          <div><span>What you get</span><p>A number to add to your next estimate, so the deadlines you promise are realistic.</p></div>
        </section>

        {/* ---------- 1. What it is, and the answer ---------- */}
        <section className="hero">
          <div className="heroText">
            <p className="eyebrow">Demo · {data.team}, a fictional team · {tasks.length} closed {tool} {noun}s · {trend.length} sprints</p>
            <h1>
              Tasks take <em>{overPct}% longer</em> than planned.
            </h1>
            <p className="lede">
              Estimate Lens compares how long {tool} {noun}s were <strong>estimated</strong> to take with how long they <strong>really took</strong>,
              finds where the team misjudges, and tells you how much to add to the next estimate.
            </p>
          </div>
          <div className="hoursCompare" aria-label="Planned versus actual hours">
            <HoursBar label="Planned" hours={overall.estimateHours} max={overall.trackedHours} kind="est" />
            <HoursBar label="Actually took" hours={overall.trackedHours} max={overall.trackedHours} kind="tracked" />
            <p>
              <strong>{unplanned}h</strong> nobody planned for, about {Math.round(unplanned / 6)} working days of one person.
            </p>
          </div>
        </section>

        <LiveUpdates
          product="Estimate Lens"
          intro={`Get a short message when the team's estimates drift, even when you are away from your desk. Pick where it should arrive and what counts as urgent.`}
          rules={[
            { id: "over", label: `a ${noun} runs far over its estimate`, message: `${noun[0].toUpperCase()}${noun.slice(1)} "${misses[0].task.name}" took ${fmtH(misses[0].task.trackedHours)} against ${fmtH(misses[0].task.estimateHours)} estimated (+${Math.round((misses[0].ratio - 1) * 100)}%).` },
            { id: "team", label: "the team falls behind its plan", message: `Tasks are taking ${overPct}% longer than planned: ${unplanned}h nobody planned for.` },
            { id: "type", label: "one kind of work keeps slipping", message: `${worstType.key[0].toUpperCase()}${worstType.key.slice(1)} tasks run ${Math.round((worstType.factor - 1) * 100)}% over. Add about ${typeAdd}% to the next estimate.` },
          ]}
        />

        <AskClaude source={tool.toLowerCase()} examples={["Where do we misjudge the most?", "How should I estimate an integration task?", "Are we getting better?"]} />

        <section className="stats two">
          <Stat icon={<Target size={16} />} label="Finished close to plan" value={fmtPct(overall.accurateShare)} note={`within ±20% of the estimate · ${Math.round(overall.accurateShare * tasks.length)} of ${tasks.length} tasks`} />
          <Stat icon={<ArrowUpRight size={16} />} label="Took much longer" value={fmtPct(overall.overrunShare)} note="more than 20% over the estimate" tone="over" />
        </section>

        {/* ---------- 2. Three things to know ---------- */}
        <section>
          <h2 className="sectionTitle">Three things to know</h2>
          <div className="three">
            <article className="card know over">
              <small>Biggest blind spot</small>
              <strong>{typeLabel(worstType.key)}s: {fmtDelta(worstType.factor)}</strong>
              <p>{typeLabel(worstType.key)} tasks {tookPhrase(worstType.factor)}. Only {fmtPct(worstType.accurateShare)} finished close to plan.</p>
              <p className="action"><Lightbulb size={14} /> Add about {typeAdd}% to {worstType.key} estimates.</p>
            </article>
            {worstTag && (
              <article className="card know over">
                <small>Hidden extra work</small>
                <strong>#{worstTag.key}: {fmtDelta(worstTag.factor)}</strong>
                <p>Tasks tagged #{worstTag.key} {tookPhrase(worstTag.factor)} ({worstTag.count} tasks).</p>
                <p className="action"><Lightbulb size={14} /> Add about {tagAdd}% when a task touches {worstTag.key} work.</p>
              </article>
            )}
            <article className="card know good">
              <small>It is getting better</small>
              <strong>{fmtDelta(before.factor)} → {fmtDelta(after.factor)}</strong>
              <p>After the team's estimation retro (a meeting to improve how they estimate), tasks finishing close to plan rose from {fmtPct(before.accurateShare)} to {fmtPct(after.accurateShare)}.</p>
              <p className="action"><Lightbulb size={14} /> Keep re-estimating in planning.</p>
            </article>
          </div>
        </section>

        {/* ---------- 3. Calculator ---------- */}
        <EstimateCalculator tasks={tasks} people={data.people} />

        {/* ---------- 4. Trend ---------- */}
        <section className="card panel">
          <div className="panelHead">
            <div>
              <h2>Is the team getting better?</h2>
              <p>
                Average overrun fell from {fmtDelta(geo(trend.filter((p) => p.sprint <= RETRO_AFTER_SPRINT).map((p) => p.factor)))} to{" "}
                {fmtDelta(geo(trend.filter((p) => p.sprint > RETRO_AFTER_SPRINT).map((p) => p.factor)))} after the retro at the end of sprint {RETRO_AFTER_SPRINT}.
              </p>
            </div>
          </div>
          <HowTo>The line shows how much longer tasks took than estimated in each sprint. Lower is better; 0% means estimates were exact on average.</HowTo>
          <SprintTrend points={trend} retroAfter={RETRO_AFTER_SPRINT} />
          <h3 className="subhead">Tasks that finished close to plan (within ±20%), per sprint</h3>
          <AccuracyBars points={trend} retroAfter={RETRO_AFTER_SPRINT} />
        </section>

        {/* ---------- 5. Details ---------- */}
        <details className="details">
          <summary>
            <span>Detailed analysis</span>
            <small>every task plotted, breakdowns, heatmap, correction rules, biggest misses, the full written review</small>
          </summary>

          <div className="detailsBody">
            <section className="split">
              <article className="card panel">
                <div className="panelHead">
                  <div>
                    <h2>Estimate vs actual, every task</h2>
                  </div>
                </div>
                <HowTo>
                  Each dot is one closed task. Horizontal: what the team estimated. Vertical: what it really took. Dots above the dashed line took longer than
                  estimated; dots below finished early. Both scales are logarithmic, so small and big tasks fit on one chart.
                </HowTo>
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
                    <h2><Sparkles size={17} /> The full written review</h2>
                    <p>
                      {insights.source === "gemini"
                        ? `Written by ${insights.model ?? "Gemini"} from the computed numbers, then saved, so the page makes no AI calls.`
                        : "Plain-language review generated from the computed numbers."}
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

            <section className="split even">
              <article className="card panel">
                <div className="panelHead">
                  <div>
                    <h2>Who and what runs over</h2>
                  </div>
                </div>
                <HowTo>Each bar is a group of tasks. A bar to the right of 0% means those tasks took longer than estimated; to the left, they finished early.</HowTo>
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
                    <h2>Task type × person</h2>
                  </div>
                </div>
                <HowTo>Where one person's habits meet one kind of work. Red: those tasks took longer than estimated. Blue: faster. Blank: fewer than 3 tasks.</HowTo>
                <div className="heatScroll">
                  <Heatmap cells={cells} rows={typesByFactor} cols={peopleByFactor} rowLabel={typeLabel} colLabel={firstName} />
                </div>
                <DivergingLegend />
              </article>
            </section>

            <section className="card panel">
              <div className="panelHead">
                <div>
                  <h2>What to plan when you estimate 8 hours</h2>
                </div>
              </div>
              <HowTo>
                The correction for each kind of task, as a worked example. "Plan for" is the most likely time; "Safe to promise" is the time you will beat four times out of five.
              </HowTo>
              <div className="tableWrap">
                <table className="rules">
                  <thead>
                    <tr><th>Task type</th><th className="num">Plan for</th><th className="num">Safe to promise</th><th>Note</th></tr>
                  </thead>
                  <tbody>
                    {insights.rules.map((r) => (
                      <tr key={r.key}>
                        <td><span className={`typeDot b${bucket(r.multiplier)}`} />{typeLabel(r.key)}</td>
                        <td className="num">{fmtH(round1(8 * r.multiplier))}</td>
                        <td className="num">{fmtH(round1(8 * r.multiplier * (1 + r.buffer)))}</td>
                        <td className="muted">{r.note}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="card panel">
              <div className="panelHead">
                <div>
                  <h2>Biggest misses</h2>
                </div>
              </div>
              <HowTo>The tasks that took the most extra hours compared with the estimate. Worth a look in the next retro.</HowTo>
              <div className="tableWrap missTable">
                <table>
                  <thead>
                    <tr><th>Task</th><th>Type</th><th>Owner</th><th>Sprint</th><th className="num">Estimated</th><th className="num">Took</th><th className="num">Extra</th></tr>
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
                        <td className="num over">+{fmtH(overHours)} <small>{fmtDelta(ratio)}</small></td>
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
                      {fmtH(task.estimateHours)} estimated → {fmtH(task.trackedHours)} tracked ({fmtDelta(ratio)})
                    </small>
                  </li>
                ))}
              </ul>
            </section>

            <section className="card panel howCalc">
              <h2>How it is calculated</h2>
              <p>
                For every closed task: tracked time ÷ estimated time. A group's average is the <em>geometric mean</em> of those ratios, so a task that took twice as long
                and one that took half as long cancel out instead of skewing the result. "Close to plan" means within ±20% of the estimate.
              </p>
              <p>
                "Most likely" is the group's median overrun; "safe to promise" adds the gap up to the 80th percentile, so it covers four tasks out of five. The calculator reads the
                bias from the sprints after the retro and the spread from all sprints, and shrinks person and tag adjustments towards zero when a group has few tasks.
                The AI only writes the explanations; every number comes from this calculation and is checked against it before the text is saved.
              </p>
            </section>
          </div>
        </details>

        <footer className="foot">
          <p>
            {tool === "Jira"
              ? "Data: sample data shaped like a Jira project (issues, original estimate, time spent). It is the same made-up team as the ClickUp version; no Jira workspace is connected."
              : data.source === "clickup"
                ? "Data: closed tasks of a fictional team, read back from a demo space in ClickUp through the ClickUp API."
                : "Data: a synthetic, fictional ClickUp team generated with a fixed seed."}{" "}
            Time is the {tool} estimate vs tracked time.
          </p>
          {REPO_URL && <a href={REPO_URL} target="_blank" rel="noreferrer">How it works →</a>}
        </footer>
      </main>
    </div>
  );
}

/** A one-line "how to read this" caption under a chart title. */
function HowTo({ children }: { children: React.ReactNode }) {
  return (
    <p className="howto">
      <Info size={14} aria-hidden /> <span>{children}</span>
    </p>
  );
}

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
          <h2><Calculator size={17} /> Plan your next task</h2>
          <p>Try it: move the slider, pick the kind of task and any risks. Estimate Lens shows how long it will likely take, based on how this team really performed.</p>
        </div>
      </div>
      <div className="calcGrid">
        <div className="calcInputs">
          <label className="field">
            <span>Your estimate: <strong>{fmtH(hours)}</strong></span>
            <input type="range" min={1} max={40} step={1} value={hours} onChange={(e) => setHours(Number(e.target.value))} aria-label="Your estimate in hours" />
          </label>
          <div className="field">
            <span>What kind of task?</span>
            <div className="chips">
              {TASK_TYPES.map((t) => (
                <button key={t} className={type === t ? "on" : ""} aria-pressed={type === t} onClick={() => setType(t)}>{typeLabel(t)}</button>
              ))}
            </div>
          </div>
          <div className="field">
            <span>Who will do it? (optional)</span>
            <div className="chips">
              <button className={person === "" ? "on" : ""} aria-pressed={person === ""} onClick={() => setPerson("")}>Not decided</button>
              {people.map((p) => (
                <button key={p} className={person === p ? "on" : ""} aria-pressed={person === p} onClick={() => setPerson(p)}>{firstName(p)}</button>
              ))}
            </div>
          </div>
          <div className="field">
            <span>Anything risky?</span>
            <div className="chips">
              {RISK_TAGS.map((t) => (
                <button key={t} className={tags.includes(t) ? "on" : ""} aria-pressed={tags.includes(t)} onClick={() => toggleTag(t)}>#{t}</button>
              ))}
            </div>
          </div>
        </div>

        <div className="calcResult" aria-live="polite">
          <div className="resultNumbers">
            <div><small>Most likely</small><strong>{fmtH(round1(result.expected))}</strong></div>
            <div className="safe"><small>Safe to promise</small><strong>{fmtH(round1(result.safe))}</strong></div>
          </div>
          <p className="resultNote">
            You said {fmtH(hours)}. Expect about <strong>{fmtH(round1(result.expected))}</strong> ({fmtDelta(result.multiplier)}); promise <strong>{fmtH(round1(result.safe))}</strong> to be right four times out of five.
          </p>
          <div className="ruler">
            <RulerBar label="You said" value={hours} max={max} kind="est" />
            <RulerBar label="Most likely" value={result.expected} max={max} kind="likely" />
            <RulerBar label="Safe" value={result.safe} max={max} kind="safe" />
          </div>
          <details className="why">
            <summary>Why these numbers?</summary>
            <ul className="steps">
              {result.steps.map((s) => (
                <li key={s.label}>
                  <span>{s.label}</span>
                  <span className={s.factor > 1.02 ? "over" : s.factor < 0.98 ? "early" : ""}>
                    {s.factor >= 1 ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />} {fmtDelta(s.factor)}
                  </span>
                </li>
              ))}
              <li className="total"><span>Together</span><span>{fmtDelta(result.multiplier)}</span></li>
            </ul>
          </details>
        </div>
      </div>
    </section>
  );
}

function RulerBar({ label, value, max, kind }: { label: string; value: number; max: number; kind: string }) {
  return (
    <div className="rulerRow">
      <span>{label}</span>
      <span className="hoursTrack"><span className={`hoursFill ${kind}`} style={{ width: `${(value / max) * 100}%` }} /></span>
      <strong>{fmtH(round1(value))}</strong>
    </div>
  );
}

// ---------- source picker ----------

export interface Source { id: string; label: string; tool: "ClickUp" | "Jira"; note: string; data: Dataset }

export default function Dashboard({ sources, insights }: { sources: Source[]; insights: Insights }) {
  const [id, setId] = useState(sources[0].id);
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get("source");
    if (fromUrl && sources.some((s) => s.id === fromUrl)) setId(fromUrl);
    else if (sources.length > 1 && !sessionStorage.getItem("estimate-lens-source-seen")) setAsking(true);
  }, [sources]);

  const choose = (next: string) => {
    setId(next);
    setAsking(false);
    sessionStorage.setItem("estimate-lens-source-seen", "1");
    const url = new URL(window.location.href);
    url.searchParams.set("source", next);
    window.history.replaceState(null, "", url);
  };

  const current = sources.find((s) => s.id === id) ?? sources[0];
  const switcher = (
    <label className="chip picker">
      Tasks from
      <select value={current.id} onChange={(e) => choose(e.target.value)} aria-label="Tool the tasks come from">
        {sources.map((s) => (
          <option key={s.id} value={s.id}>{s.label}</option>
        ))}
      </select>
    </label>
  );

  return (
    <>
      <View key={current.id} data={current.data} insights={insights} tool={current.tool} switcher={switcher} />
      {asking && (
        <div className="modalBack" role="dialog" aria-modal="true" aria-labelledby="pickTitle">
          <div className="modal card">
            <h2 id="pickTitle">Which tool does your team plan work in?</h2>
            <p>Pick a tool and the demo loads a ready-made fake team from it. Nothing is typed in or sent anywhere, and no real data is shown.</p>
            <div className="pickList">
              {sources.map((s) => (
                <button key={s.id} onClick={() => choose(s.id)}>
                  <strong>{s.label}</strong>
                  <small>{s.note}</small>
                </button>
              ))}
            </div>
            <button className="skip" onClick={() => choose(current.id)}>Skip, show the default</button>
          </div>
        </div>
      )}
    </>
  );
}
