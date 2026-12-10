"use client";

// Hand-drawn SVG charts. No chart library: the shapes are simple and this
// keeps the bundle small and the styling fully under our control.

import { useState, type ReactNode } from "react";
import type { GroupStats, HeatCell, SprintPoint } from "../lib/analysis";
import type { Task } from "../lib/types";

// ---------- shared helpers ----------

/** Diverging bucket: negative = finished early, positive = overran. */
export function bucket(factor: number) {
  if (factor < 0.8) return -2;
  if (factor < 0.95) return -1;
  if (factor <= 1.05) return 0;
  if (factor <= 1.2) return 1;
  if (factor <= 1.45) return 2;
  if (factor <= 1.8) return 3;
  return 4;
}

/** Round chart geometry so server and browser math produce identical markup. */
const px = (v: number) => Math.round(v * 100) / 100;

export const fmtX = (v: number) => `${v.toFixed(2)}×`;
export const fmtH = (v: number) => `${Number.isInteger(v) ? v : v.toFixed(v < 10 ? 2 : 1).replace(/0$/, "")}h`;
export const fmtPct = (v: number) => `${Math.round(v * 100)}%`;

interface Tip {
  x: number;
  y: number;
  content: ReactNode;
}

function useTip() {
  const [tip, setTip] = useState<Tip | null>(null);
  const show = (e: React.MouseEvent | React.FocusEvent, content: ReactNode) => {
    const box = (e.currentTarget as Element).closest(".chart")!.getBoundingClientRect();
    const target = (e as React.MouseEvent).clientX !== undefined && "clientX" in e
      ? { x: (e as React.MouseEvent).clientX, y: (e as React.MouseEvent).clientY }
      : (() => {
          const r = (e.currentTarget as Element).getBoundingClientRect();
          return { x: r.left + r.width / 2, y: r.top };
        })();
    setTip({ x: target.x - box.left, y: target.y - box.top, content });
  };
  const node = tip ? (
    <div className="tooltip" style={{ left: tip.x, top: tip.y }} role="status">
      {tip.content}
    </div>
  ) : null;
  return { show, hide: () => setTip(null), node };
}

// ---------- Scatter: estimate vs actual ----------

// Log scales. The x range stops where estimates stop; tracked time runs higher.
const X_MIN = 0.35, X_MAX = 32;
const Y_MIN = 0.25, Y_MAX = 96;

export function EstimateScatter({ tasks, highlight }: { tasks: Task[]; highlight: (t: Task) => boolean }) {
  const { show, hide, node } = useTip();
  const W = 640, H = 420, L = 52, R = 16, T = 14, B = 44;
  const clampX = (v: number) => Math.min(X_MAX, Math.max(X_MIN, v));
  const clampY = (v: number) => Math.min(Y_MAX, Math.max(Y_MIN, v));
  const lx = (v: number) => px(L + ((Math.log2(clampX(v)) - Math.log2(X_MIN)) / (Math.log2(X_MAX) - Math.log2(X_MIN))) * (W - L - R));
  const ly = (v: number) => px(H - B - ((Math.log2(clampY(v)) - Math.log2(Y_MIN)) / (Math.log2(Y_MAX) - Math.log2(Y_MIN))) * (H - T - B));
  const xTicks = [0.5, 1, 2, 4, 8, 16, 32];
  const yTicks = [0.5, 1, 2, 4, 8, 16, 32, 64];
  // Deterministic jitter so tasks with identical values do not hide each other.
  const jitter = (id: string, k: number) => ((id.charCodeAt(k) * 7 + id.charCodeAt(k + 1) * 13) % 11 - 5) / 120;
  const sorted = [...tasks].sort((a, b) => Number(highlight(a)) - Number(highlight(b)));

  return (
    <div className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Scatter plot of estimated versus tracked hours per task, log scale">
        {xTicks.map((t) => (
          <g key={`x${t}`}>
            <line className="grid" x1={lx(t)} x2={lx(t)} y1={T} y2={H - B} />
            <text className="tick" x={lx(t)} y={H - B + 16} textAnchor="middle">{fmtH(t)}</text>
          </g>
        ))}
        {yTicks.map((t) => (
          <g key={`y${t}`}>
            <line className="grid" x1={L} x2={W - R} y1={ly(t)} y2={ly(t)} />
            <text className="tick" x={L - 8} y={ly(t) + 4} textAnchor="end">{fmtH(t)}</text>
          </g>
        ))}
        <polygon
          className="band"
          points={[[X_MIN, 1.2], [X_MAX, 1.2], [X_MAX, 0.8], [X_MIN, 0.8]].map(([v, k]) => `${lx(v)},${ly(v * k)}`).join(" ")}
        />
        <line className="diagonal" x1={lx(X_MIN)} y1={ly(X_MIN)} x2={lx(X_MAX)} y2={ly(X_MAX)} />
        <text className="annot" x={lx(0.42)} y={ly(0.42 * 0.8) + 14}>perfect estimate (±20% band)</text>
        <text className="annot over" x={lx(0.7)} y={ly(24)}>took longer ↑</text>
        <text className="annot early" x={lx(16)} y={ly(1.5)}>finished early ↓</text>
        <text className="axisTitle" x={(L + W - R) / 2} y={H - 6} textAnchor="middle">Estimated hours</text>
        <text className="axisTitle" transform={`translate(14 ${(T + H - B) / 2}) rotate(-90)`} textAnchor="middle">Tracked hours</text>
        {sorted.map((t) => {
          const on = highlight(t);
          const r = t.trackedHours / t.estimateHours;
          const cx = lx(t.estimateHours * 2 ** jitter(t.id, 3));
          const cy = ly(t.trackedHours * 2 ** jitter(t.id, 5));
          return (
            <circle
              key={t.id}
              cx={cx}
              cy={cy}
              r={on ? 5 : 3.5}
              className={`dot d${Math.sign(bucket(r)) || 0} ${on ? "" : "dim"}`}
              tabIndex={on ? 0 : -1}
              onMouseMove={(e) => show(e, <TaskTip task={t} />)}
              onFocus={(e) => show(e, <TaskTip task={t} />)}
              onMouseLeave={hide}
              onBlur={hide}
            />
          );
        })}
      </svg>
      {node}
    </div>
  );
}

function TaskTip({ task }: { task: Task }) {
  const r = task.trackedHours / task.estimateHours;
  return (
    <>
      <strong>{task.name}</strong>
      <span>
        {fmtH(task.estimateHours)} estimated → {fmtH(task.trackedHours)} tracked ({fmtX(r)})
      </span>
      <span className="muted">
        {task.type} · {task.assignee} · Sprint {task.sprint}
        {task.tags.length ? ` · #${task.tags.join(" #")}` : ""}
      </span>
    </>
  );
}

// ---------- Diverging bias bars ----------

export function BiasBars({ groups, label }: { groups: GroupStats[]; label: (k: string) => string }) {
  const { show, hide, node } = useTip();
  const min = 0.6, max = 2;
  const pos = (v: number) => px(((Math.log(Math.min(max, Math.max(min, v))) - Math.log(min)) / (Math.log(max) - Math.log(min))) * 100);
  const one = pos(1);
  return (
    <div className="chart bias">
      <div className="biasAxis" aria-hidden>
        <span style={{ left: `${pos(0.75)}%` }}>0.75×</span>
        <span style={{ left: `${one}%` }}>1× on estimate</span>
        <span style={{ left: `${pos(1.5)}%` }}>1.5×</span>
        <span style={{ left: `${pos(2)}%` }}>2×</span>
      </div>
      {groups.map((g) => {
        const p = pos(g.factor);
        const left = Math.min(p, one);
        const width = Math.abs(p - one);
        const tip = (
          <>
            <strong>{label(g.key)}</strong>
            <span>{fmtX(g.factor)} the estimate on average ({g.count} tasks)</span>
            <span className="muted">
              {fmtH(Math.round(g.estimateHours))} estimated → {fmtH(Math.round(g.trackedHours))} tracked · {fmtPct(g.accurateShare)} within ±20%
            </span>
          </>
        );
        return (
          <div
            className="biasRow"
            key={g.key}
            tabIndex={0}
            onMouseMove={(e) => show(e, tip)}
            onFocus={(e) => show(e, tip)}
            onMouseLeave={hide}
            onBlur={hide}
          >
            <span className="biasLabel">
              {label(g.key)} <small>{g.count}</small>
            </span>
            <span className="biasTrack">
              <span className="biasOne" style={{ left: `${one}%` }} />
              <span className={`biasBar b${bucket(g.factor)} ${g.factor >= 1 ? "right" : "left"}`} style={{ left: `${px(left)}%`, width: `${px(Math.max(width, 0.6))}%` }} />
            </span>
            <span className="biasValue">{fmtX(g.factor)}</span>
          </div>
        );
      })}
      {node}
    </div>
  );
}

// ---------- Sprint trend ----------

export function SprintTrend({ points, retroAfter }: { points: SprintPoint[]; retroAfter: number }) {
  const { show, hide, node } = useTip();
  const W = 640, H = 250, L = 46, R = 16, T = 18, B = 34;
  const yMin = 0.9, yMax = 2.2;
  const x = (i: number) => px(L + (i / (points.length - 1)) * (W - L - R));
  const y = (v: number) => px(T + (1 - (Math.min(yMax, Math.max(yMin, v)) - yMin) / (yMax - yMin)) * (H - T - B));
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p.factor)}`).join(" ");
  const area = `M${x(0)},${y(points[0].p80)} ` + points.map((p, i) => `L${x(i)},${y(p.p80)}`).join(" ") + " " + [...points].reverse().map((p, i) => `L${x(points.length - 1 - i)},${y(p.median)}`).join(" ") + " Z";
  const retroX = (x(retroAfter - 1) + x(retroAfter)) / 2;
  return (
    <div className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Average overrun factor per sprint">
        {[1, 1.25, 1.5, 1.75, 2].map((v) => (
          <g key={v}>
            <line className={v === 1 ? "baseline" : "grid"} x1={L} x2={W - R} y1={y(v)} y2={y(v)} />
            <text className="tick" x={L - 8} y={y(v) + 4} textAnchor="end">{v.toFixed(2).replace(/0$/, "")}×</text>
          </g>
        ))}
        <rect className="retroZone" x={retroX} y={T} width={W - R - retroX} height={H - T - B} />
        <line className="retro" x1={retroX} x2={retroX} y1={T - 6} y2={H - B} />
        <text className="annot" x={retroX + 6} y={T + 6}>Estimation retro</text>
        <path className="trendBand" d={area} />
        <path className="trendLine" d={line} />
        {points.map((p, i) => {
          const tip = (
            <>
              <strong>Sprint {p.sprint}</strong>
              <span>{fmtX(p.factor)} the estimate on average</span>
              <span className="muted">median {fmtX(p.median)} · P80 {fmtX(p.p80)} · {fmtPct(p.accurateShare)} within ±20% · {p.count} tasks</span>
            </>
          );
          return (
            <g key={p.sprint}>
              <rect className="hit" x={x(i) - 20} y={T} width={40} height={H - T - B} onMouseMove={(e) => show(e, tip)} onMouseLeave={hide} />
              <circle className="trendDot" cx={x(i)} cy={y(p.factor)} r={5} tabIndex={0} onFocus={(e) => show(e, tip)} onBlur={hide} />
              <text className="tick" x={x(i)} y={H - B + 18} textAnchor="middle">S{p.sprint}</text>
            </g>
          );
        })}
      </svg>
      <div className="legend">
        <span><i className="key line" /> average (geometric mean)</span>
        <span><i className="key area" /> median to P80, the range a buffer must cover</span>
      </div>
      {node}
    </div>
  );
}

export function AccuracyBars({ points, retroAfter }: { points: SprintPoint[]; retroAfter: number }) {
  return (
    <div className="accuracy" role="img" aria-label="Share of tasks within 20 percent of the estimate, per sprint">
      {points.map((p) => (
        <div key={p.sprint} className={p.sprint > retroAfter ? "after" : ""} title={`Sprint ${p.sprint}: ${fmtPct(p.accurateShare)} within ±20%`}>
          <span className="accValue">{fmtPct(p.accurateShare)}</span>
          <span className="accBar" style={{ height: `${p.accurateShare * 100}%` }} />
          <small>S{p.sprint}</small>
        </div>
      ))}
    </div>
  );
}

// ---------- Heatmap ----------

export function Heatmap({ cells, rows, cols, rowLabel, colLabel }: { cells: HeatCell[]; rows: string[]; cols: string[]; rowLabel: (k: string) => string; colLabel: (k: string) => string }) {
  const { show, hide, node } = useTip();
  return (
    <div className="chart heat" style={{ gridTemplateColumns: `minmax(110px, 1.3fr) repeat(${cols.length}, minmax(52px, 1fr))` }}>
      <span />
      {cols.map((c) => (
        <span key={c} className="heatCol">{colLabel(c)}</span>
      ))}
      {rows.map((r) => (
        <div key={r} className="heatRowWrap" style={{ display: "contents" }}>
          <span className="heatRow">{rowLabel(r)}</span>
          {cols.map((c) => {
            const cell = cells.find((x) => x.row === r && x.col === c)!;
            const tip = cell.factor === null
              ? <><strong>{rowLabel(r)} · {colLabel(c)}</strong><span className="muted">{cell.count} task{cell.count === 1 ? "" : "s"}, too few to judge</span></>
              : <><strong>{rowLabel(r)} · {colLabel(c)}</strong><span>{fmtX(cell.factor)} the estimate across {cell.count} tasks</span></>;
            return (
              <span
                key={c}
                tabIndex={0}
                className={`heatCell ${cell.factor === null ? "empty" : `b${bucket(cell.factor)}`}`}
                onMouseMove={(e) => show(e, tip)}
                onFocus={(e) => show(e, tip)}
                onMouseLeave={hide}
                onBlur={hide}
              >
                {cell.factor === null ? "·" : cell.factor.toFixed(2)}
              </span>
            );
          })}
        </div>
      ))}
      {node}
    </div>
  );
}

export function DivergingLegend() {
  return (
    <div className="divLegend">
      <span>finished early</span>
      {[-2, -1, 0, 1, 2, 3, 4].map((b) => <i key={b} className={`b${b}`} />)}
      <span>took longer</span>
    </div>
  );
}
