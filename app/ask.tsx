"use client";

import { useState } from "react";

export default function AskClaude({ source, examples }: { source: string; examples: string[] }) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);

  const ask = async (q: string) => {
    if (!q.trim() || busy) return;
    setQuestion(q);
    setBusy(true);
    setAnswer("");
    try {
      const res = await fetch("/api/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: q, source }) });
      const data = await res.json();
      setAnswer(data.answer ?? data.error ?? "Something went wrong.");
    } catch {
      setAnswer("Could not reach the server.");
    }
    setBusy(false);
  };

  return (
    <section className="card ask">
      <h2>Ask Claude about this data</h2>
      <div className="askExamples">
        {examples.map((e) => <button key={e} type="button" onClick={() => ask(e)}>{e}</button>)}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); ask(question); }}>
        <input value={question} maxLength={300} onChange={(e) => setQuestion(e.target.value)} placeholder="Type your question" aria-label="Your question" />
        <button type="submit" disabled={busy}>{busy ? "Thinking…" : "Ask"}</button>
      </form>
      <p className="askAnswer" aria-live="polite">{answer}</p>
    </section>
  );
}
