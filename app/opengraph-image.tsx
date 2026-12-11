// Link preview image (resume, LinkedIn, chat apps). Rendered once at build time.
import { ImageResponse } from "next/og";
import dataset from "../data/tasks.json";
import { groupBy, stats } from "../lib/analysis";
import type { Dataset } from "../lib/types";

export const alt = "Estimate Lens: estimation accuracy for ClickUp teams";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  const { tasks } = dataset as Dataset;
  const s = stats("all", tasks);
  const label: Record<string, string> = { feature: "Feature", bug: "Bug", chore: "Chore", integration: "Integration", spike: "Spike" };
  const bars = groupBy(tasks, "type").map((g) => ({ label: label[g.key] ?? g.key, v: g.factor }));
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#f6f5f2", color: "#1b1a17", padding: 64, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: 640 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 32, fontWeight: 700 }}>
            <div style={{ width: 52, height: 52, borderRadius: 12, background: "#1b1a17", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <div style={{ width: 26, height: 26, borderRadius: 13, border: "4px solid #f6f5f2", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <div style={{ width: 8, height: 8, borderRadius: 4, background: "#e0604a" }} />
              </div>
            </div>
            Estimate Lens
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 76, fontWeight: 800, lineHeight: 1.02, letterSpacing: -3, display: "flex", flexWrap: "wrap" }}>
              <span style={{ marginRight: 18 }}>Tasks take</span><span style={{ color: "#c0392b", marginRight: 18 }}>{`${Math.round((s.factor - 1) * 100)}% longer`}</span><span>than planned.</span>
            </div>
            <div style={{ fontSize: 28, color: "#69655d", marginTop: 20 }}>
              See how long ClickUp tasks really take compared with the estimate, and how much to add next time.
            </div>
          </div>
          <div style={{ fontSize: 22, color: "#69655d", display: "flex" }}>{`${tasks.length} closed tasks · 8 sprints · demo data`}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", gap: 22, marginLeft: 56, flex: 1 }}>
          {bars.map((b) => (
            <div key={b.label} style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 22 }}>
              <div style={{ width: 120, display: "flex" }}>{b.label}</div>
              <div style={{ display: "flex", width: 220, height: 26 }}>
                <div style={{ width: 70, display: "flex", justifyContent: "flex-end" }}>
                  {b.v < 1 && <div style={{ width: (1 - b.v) * 150, height: 26, background: "#2f7fd9", borderRadius: "5px 0 0 5px" }} />}
                </div>
                <div style={{ width: 3, height: 34, marginTop: -4, background: "#c9c4b9" }} />
                {b.v >= 1 && <div style={{ width: Math.max(4, (b.v - 1) * 130), height: 26, background: b.v > 1.45 ? "#e0604a" : "#f19a83", borderRadius: "0 5px 5px 0" }} />}
              </div>
              <div style={{ fontWeight: 700, display: "flex" }}>{`${b.v < 1 ? "−" : "+"}${Math.abs(Math.round((b.v - 1) * 100))}%`}</div>
            </div>
          ))}
        </div>
      </div>
    ),
    size,
  );
}
