# Estimate Lens

**How accurate are your team's estimates, and how should you correct them?**

Estimate Lens takes closed ClickUp tasks with their time estimate and tracked
time, finds where the team consistently over- or underestimates (by task type,
tag, person and task size), explains the patterns in plain language and turns
them into correction factors and a planning buffer. A calculator applies those
corrections to a new estimate.

**Live demo:** https://estimate-lens.vercel.app

The public demo runs on a synthetic ClickUp team. It needs no accounts or keys,
and visitors trigger no ClickUp or AI calls.

## What you see

- **Headline:** how much longer work takes than estimated, and the hours nobody planned for.
- **Estimate vs actual:** every task on a log-log scatter, with the ±20% "accurate" band.
- **Who and what overruns:** diverging bars by task type, tag, person or size.
- **Trend over sprints:** average overrun and the median-to-P80 range per sprint, before and after an estimation retro.
- **Task type × person heatmap:** where a personal habit meets a kind of work.
- **What the data says:** a plain-language brief written by Gemini from the computed numbers (or a deterministic template without a key).
- **Correction rules:** per task type, a multiplier (median overrun) and a buffer (median to P80).
- **Estimate calculator:** raw estimate + type + owner + risk tags → likely (P50) and safe (P80) time, with each factor shown.
- **Biggest misses:** the tasks that overran by the most hours.

## How the numbers work

- Overrun ratio per task = tracked time ÷ estimated time.
- Group averages are **geometric means**, so a 2× overrun and a 2× underrun cancel out instead of skewing the result upwards.
- "Accurate" means within ±20% of the estimate.
- **Multiplier** = median ratio of the group, rounded to 0.05. **Buffer** = P80 ÷ median − 1, which covers four tasks out of five.
- The calculator uses only sprints after the retro, so it reflects how the team estimates now. The person and tag adjustments are shrunk towards 1 (weight n / (n + 20)), so small groups cannot swing the result.
- The AI never produces numbers: the multipliers and buffers come from the analysis, Gemini only writes the explanation, and every figure it writes is checked against the analysis before it is saved.

## Demo data

`lib/generate.ts` builds a fictional mobile team ("Pocketly Mobile": six people, eight one-week sprints, 132 closed tasks) from a fixed seed. The same 132 tasks live in a real ClickUp workspace (see below), so the demo and ClickUp hold identical data. The generator plants realistic patterns for the analysis to find:

| Planted pattern | Found by the analysis |
|---|---|
| Third-party integrations overrun most and vary most | Integration 1.83×, P80 2.37× |
| Legacy code hides extra work | #legacy 1.39× |
| Chores are padded | Chore 0.82×, none ran over |
| Personal bias: an optimistic junior, a cautious senior | Leo 1.34×, Maya 1.05× |
| An estimation retro after sprint 4 shrinks bias and noise | 1.27× → 1.13×, accuracy 35% → 59% |

One pattern came out of the data rather than the plan: small tasks (2h or less) slip the most, 1.27× against 1.15× for medium ones, because quarter-hour time tracking and context switching weigh heavily on short work. The brief reports it as found.

### Why 132 tasks

ClickUp's Free Forever plan limits time tracking. Time entries with a note or a billable flag count as "advanced time tracking" (40 uses), and after roughly 130 entries in total the API refuses to create or edit time entries at all. The demo is sized to what the free plan holds: the 132 tasks that got a time entry. Their tracked hours are frozen in ClickUp, so the generator keeps that work fixed (`generateWorkPool`) and plants the patterns through who estimated each task, how much, and in which sprint (`generateDataset`). A unit test checks that the demo's tracked hours still match.

## Running locally

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # analysis unit tests
```

Optional scripts (copy `.env.example` to `.env.local` first):

| Command | What it does |
|---|---|
| `npm run generate:demo` | Regenerates `data/tasks.json` from the seed. |
| `npm run generate:insights` | Rewrites `data/insights.json`. Uses Gemini (free tier, `gemini-3.5-flash`) if `GEMINI_API_KEY` is set. Every "1.83×", "27%" or "249 hours" in the model's text is checked against the computed facts; on a mismatch it retries, and falls back to the deterministic template. |
| `npm run clickup:seed` | Syncs the demo team into your ClickUp workspace: a space, a folder, one list per sprint, closed tasks with time estimates, tags (`type-*`, `owner-*`, topical) and plain time entries. Existing tasks are updated in place (estimate, owner, sprint). Resumable; a few minutes because of the free-plan rate limit (100 requests a minute). |
| `npm run clickup:import` | Pulls closed tasks with estimate and tracked time from a ClickUp folder into `data/tasks.clickup.json`. Add `-- --out data/tasks.json` to make the dashboard use it. Works with a real team folder too: owner comes from the assignee, task type from a `type-<name>` tag. |

## Stack

Next.js (App Router, fully static page), TypeScript, hand-drawn SVG charts (no chart library), lucide icons. Gemini free tier for the offline brief. ClickUp API v2 for the optional seed and import. Deployed on Vercel.

## Project layout

```
app/          page, dashboard and charts
lib/          types, demo generator, analysis, insight brief, ClickUp client
scripts/      data, insight and ClickUp scripts
data/         committed dataset and brief used by the deployed demo
tests/        node:test unit tests
```
