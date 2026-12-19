"use client";

import { useEffect, useState } from "react";

// "Live updates" card: the visitor chooses where urgent news should reach them and what counts as urgent,
// then previews the message. It is a preview only: this public demo sends nothing and asks for no phone number.

export type AlertRule = { id: string; label: string; message: string };

const CHANNELS = [
  { id: "telegram", name: "Telegram" },
  { id: "whatsapp", name: "WhatsApp" },
  { id: "slack", name: "Slack" },
  { id: "teams", name: "Microsoft Teams" },
  { id: "email", name: "Email" },
] as const;
type ChannelId = (typeof CHANNELS)[number]["id"];

export default function LiveUpdates({ product, rules, intro }: { product: string; rules: AlertRule[]; intro: string }) {
  const storeKey = "live-updates-" + product.toLowerCase().replace(/\s+/g, "-");
  const [channel, setChannel] = useState<ChannelId>("telegram");
  const [on, setOn] = useState<string[]>(() => rules.map((r) => r.id));
  const [shown, setShown] = useState(false);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storeKey) ?? "null");
      if (saved?.channel && CHANNELS.some((c) => c.id === saved.channel)) setChannel(saved.channel);
      if (Array.isArray(saved?.on)) setOn(saved.on.filter((id: string) => rules.some((r) => r.id === id)));
    } catch {}
  }, [storeKey, rules]);

  const save = (c: ChannelId, o: string[]) => {
    try { localStorage.setItem(storeKey, JSON.stringify({ channel: c, on: o })); } catch {}
  };
  const pickChannel = (c: ChannelId) => { setChannel(c); save(c, on); };
  const toggle = (id: string) => {
    const next = on.includes(id) ? on.filter((x) => x !== id) : [...on, id];
    setOn(next); save(channel, next); setShown(false);
  };
  const name = CHANNELS.find((c) => c.id === channel)!.name;
  const chosen = rules.filter((r) => on.includes(r.id));

  return (
    <section className="card panel lu" aria-label="Live updates">
      <div className="luHead">
        <h2>Live updates on your phone</h2>
        <p>{intro}</p>
      </div>
      <div className="luGrid">
        <div>
          <label className="luLabel" htmlFor={"lu-ch-" + product}>Send them to</label>
          <select id={"lu-ch-" + product} className="luSelect" value={channel} onChange={(e) => pickChannel(e.target.value as ChannelId)}>
            {CHANNELS.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <fieldset className="luRules">
          <legend className="luLabel">Message me when</legend>
          {rules.map((r) => (
            <label key={r.id} className="luRule">
              <input type="checkbox" checked={on.includes(r.id)} onChange={() => toggle(r.id)} />
              <span>{r.label}</span>
            </label>
          ))}
        </fieldset>
      </div>
      <button type="button" className="luBtn" disabled={chosen.length === 0} onClick={() => setShown(true)}>
        Preview what I would get on {name}
      </button>
      {shown && (
        <div className={"luPhone ch-" + channel} aria-live="polite">
          <div className="luApp">{name} · {product}</div>
          {chosen.map((r) => <div key={r.id} className="luBubble">{r.message}<small>now</small></div>)}
        </div>
      )}
      <p className="luNote">Preview only. This demo sends nothing and never asks for a phone number. Real sending is built into the Intake Flow workflow (n8n and Telegram); the other messengers are shown as samples.</p>
    </section>
  );
}
