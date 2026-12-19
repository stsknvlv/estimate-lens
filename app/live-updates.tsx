"use client";

import { useEffect, useState } from "react";

// "Live updates" card: the visitor chooses where urgent news should reach them and what counts as urgent,
// then previews the message. Where the deployment has a messenger connected (see /api/notify), a visitor can also
// send one real test message to the developer's own account. The page never asks for a phone number.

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
  const [live, setLive] = useState<Record<string, boolean>>({});
  const [sent, setSent] = useState<"idle" | "sending" | "ok" | string>("idle");

  useEffect(() => {
    fetch("/api/notify").then((r) => (r.ok ? r.json() : {})).then(setLive).catch(() => {});
  }, []);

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
  const pickChannel = (c: ChannelId) => { setChannel(c); save(c, on); setSent("idle"); };
  const toggle = (id: string) => {
    const next = on.includes(id) ? on.filter((x) => x !== id) : [...on, id];
    setOn(next); save(channel, next); setShown(false); setSent("idle");
  };
  const name = CHANNELS.find((c) => c.id === channel)!.name;
  const chosen = rules.filter((r) => on.includes(r.id));
  const canSend = !!live[channel];

  async function sendTest() {
    setSent("sending");
    try {
      const res = await fetch("/api/notify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel, product, text: chosen[0]?.message ?? "" }),
      });
      const data = await res.json().catch(() => ({}));
      setSent(res.ok ? "ok" : data.error ?? "Could not send.");
    } catch {
      setSent("Could not send.");
    }
  }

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
      {shown && canSend && (
        <div className="luSend">
          <button type="button" className="luBtn" disabled={sent === "sending" || chosen.length === 0} onClick={sendTest}>
            {sent === "sending" ? "Sending…" : "Send a real test message to the developer's " + name}
          </button>
          {sent === "ok" && <span className="luOk" role="status">Sent. Check the developer's phone.</span>}
          {sent !== "idle" && sent !== "ok" && sent !== "sending" && <span className="luErr" role="alert">{sent}</span>}
        </div>
      )}
      <p className="luNote">
        {canSend
          ? "This channel is connected for real: the test goes to the developer's own " + name + " account (a few per visitor, rate-limited). The page never asks for your phone number."
          : "Preview only for " + name + ": nothing is sent and the page never asks for a phone number. Real sending works for the channels marked connected; the Intake Flow workflow also sends Telegram alerts through n8n."}
      </p>
    </section>
  );
}
