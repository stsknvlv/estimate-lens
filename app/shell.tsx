"use client";

// Shared page frame for the demo suite, in Steerdesk's layout: sidebar with the project card and
// section links, a top bar with a breadcrumb, and links to the other demos.
import { useEffect, useState, type ReactNode } from "react";

export interface NavItem { id: string; label: string; icon: ReactNode }

const DEMOS = [
  { id: "steerdesk", name: "Steerdesk", hint: "Delivery review in Jira", url: "https://steerdesk-demo.vercel.app" },
  { id: "estimate-lens", name: "Estimate Lens", hint: "How long tasks really take", url: "https://estimate-lens-demo.vercel.app" },
  { id: "scope-guard", name: "Scope Guard", hint: "Extra work vs the contract", url: "https://scope-guard-demo.vercel.app" },
  { id: "intake-flow", name: "Intake Flow", hint: "Sorting client requests", url: "https://intake-flow-demo.vercel.app" },
];

export function Shell({ current, icon, name, tagline, context, nav, right, children }: {
  current: string; icon: ReactNode; name: string; tagline: string;
  context: { letter: string; title: string; sub: string };
  nav: NavItem[]; right: ReactNode; children: ReactNode;
}) {
  const [active, setActive] = useState(nav[0].id);

  useEffect(() => {
    const els = nav.map((n) => document.getElementById(n.id)).filter(Boolean) as HTMLElement[];
    const io = new IntersectionObserver(
      (entries) => {
        const hit = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (hit) setActive(hit.target.id);
      },
      { rootMargin: "-20% 0px -65% 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [nav]);

  const go = (id: string) => {
    setActive(id);
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const label = nav.find((n) => n.id === active)?.label ?? nav[0].label;

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="logo" aria-hidden>{icon}</span>
          <div>{name}<small>{tagline}</small></div>
        </div>
        <div className="workspace">
          <span className="projectIcon">{context.letter}</span>
          <div><b>{context.title}</b><small>{context.sub}</small></div>
        </div>
        <div className="navLabel">WORKSPACE</div>
        <nav aria-label="Sections">
          {nav.map((n) => (
            <button key={n.id} className={active === n.id ? "selected" : ""} onClick={() => go(n.id)}>{n.icon}{n.label}</button>
          ))}
        </nav>
        <div className="navLabel demoLabel">MORE DEMOS</div>
        <nav aria-label="Other demos" className="demoNav">
          {DEMOS.map((d) =>
            d.id === current ? (
              <span key={d.id} className="here">{d.name}<small>{d.hint}</small></span>
            ) : (
              <a key={d.id} href={d.url}>{d.name}<small>{d.hint}</small></a>
            ),
          )}
        </nav>
        <div className="sidebarFoot"><span className="dot" />Fictional data only</div>
      </aside>
      <div className="mainCol">
        <header className="top">
          <div className="crumb">Workspace / {label}</div>
          <div className="topMeta">{right}</div>
        </header>
        {children}
      </div>
    </div>
  );
}
