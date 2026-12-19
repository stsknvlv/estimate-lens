# Estimate Lens

**How long do tasks really take compared with the estimate, and how much should you add next time?**

Estimate Lens takes closed ClickUp tasks with their time estimate and tracked
time, finds where the team consistently over- or underestimates (by task type,
tag, person and task size), explains the patterns in plain language and tells
you how much to add to a new estimate. Everything is shown as "% longer than
estimated", so it reads without any statistics background.

**Live demo:** https://estimate-lens-demo.vercel.app

The public demo runs on a synthetic ClickUp team. It needs no accounts or keys to browse.
Visitors trigger no ClickUp calls; the optional "Ask Claude" box calls the Claude API (see below).

## What you see

The page tells one short story first, with the analysis below it.

1. **The answer:** "Tasks take 20% longer than planned", the planned-vs-actual hours bar, and three plain tiles (finished close to plan, took much longer, the change since the team's estimation retro).
2. **Three things to know:** the biggest blind spot (integrations, +83%), hidden extra work (#legacy, +39%) and the improvement after the retro, each with one concrete action.
3. **Plan your next task:** a calculator. Enter your normal estimate, the kind of task, who will do it and any risk tags; it returns "most likely" and "safe to promise" hours, with a "why these numbers?" breakdown.
4. **Is the team getting better?** The average overrun per sprint, and the share of tasks that finished close to plan.
5. **Detailed analysis** (collapsed, each chart has a one-line "how to read this"): every task on an estimate-vs-actual scatter, bars by task type, tag, person or size, a task type × person heatmap, a worked "what to plan when you estimate 8 hours" table, the biggest misses and the full written review.

## Choose your tool

The page asks which tool the team plans work in, and a switcher in the header changes it (`?source=clickup` or `?source=jira` opens a link pre-selected).

- **ClickUp** is real: `data/tasks.clickup.json` was read back from the demo space through the ClickUp API (`npm run clickup:import`).
- **Jira** is a real Jira Cloud project (`npm run jira:seed` creates it, `npm run jira:import` reads it back). Same made-up team and identical numbers as the ClickUp version. Needs `JIRA_EMAIL` and `JIRA_TOKEN` (an Atlassian API token) only to refresh the data, not to run the demo.

Both hold identical numbers, so the analysis is the same. Only the tool wording changes.


## Ask Claude

Below the headline there is a box where a visitor can ask a question about the data in plain words. The answer comes from Claude (model `claude-haiku-5-5` by default, set `CLAUDE_MODEL` to change it). The server sends Claude only the demo's numbers, so it can answer from them and nothing else, and it never invents figures. Protection: same-site requests only, 8 questions per visitor per 10 minutes, 150 per day per server instance. Without `ANTHROPIC_API_KEY` the box says Claude is not connected and the rest of the page works as before.

## How the numbers work

- Overrun ratio per task = tracked time ÷ estimated time.
- Group averages are **geometric means**, so a 2× overrun and a 2× underrun cancel out instead of skewing the result upwards.
- "Accurate" means within ±20% of the estimate.
- The UI shows each ratio as a percentage (1.83 → "+83%", 0.82 → "−18%"). Internally the **multiplier** is the median ratio of a group, rounded to 0.05, and the **buffer** is P80 ÷ median − 1. "Most likely" is the multiplier applied to your estimate; "safe to promise" adds the buffer and covers four tasks out of five.
- The calculator reads the bias from sprints after the retro, so it reflects how the team estimates now, and the spread behind "safe to promise" from all sprints. The person and tag adjustments are shrunk towards 1 (weight n / (n + 20)), so small groups cannot swing the result.
- The AI never produces numbers: the multipliers and buffers come from the analysis, Gemini only writes the explanation, and every figure it writes is checked against the analysis before it is saved.

## Demo data

`lib/generate.ts` builds a fictional mobile team ("Pocketly Mobile": six people, eight one-week sprints, 132 closed tasks) from a fixed seed. The same 132 tasks live in a real ClickUp workspace (see below), so the demo and ClickUp hold identical data. The generator plants realistic patterns for the analysis to find:

| Planted pattern | Found by the analysis |
|---|---|
| Third-party integrations overrun most and vary most | Integration +83% |
| Legacy code hides extra work | #legacy +39% |
| Chores are padded | Chore −18%, none ran over |
| Personal bias: an optimistic junior, a cautious senior | Leo +34%, Maya +5% |
| An estimation retro after sprint 4 shrinks bias and noise | +27% → +13%, close-to-plan 35% → 59% |

One pattern came out of the data rather than the plan: small tasks (2h or less) slip the most, +27% against +15% for medium ones, because quarter-hour time tracking and context switching weigh heavily on short work. The brief reports it as found.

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

## Live updates (real test messages)

The "Live updates" card previews the message a manager would get on a phone. When messenger variables are set on the server, it can also send one real test message to the developer's own account through `/api/notify`:

| Channel | Variables | Notes |
| --- | --- | --- |
| Telegram | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | Bot token from @BotFather. |
| Slack | `SLACK_WEBHOOK_URL` | An incoming webhook. |
| WhatsApp | `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`, `WHATSAPP_TO` | Meta Cloud API test number; free text is delivered only inside the 24-hour window after the recipient writes to the test number. |

Channels without variables stay preview-only (Microsoft Teams and Email always do). Tokens stay on the server, requests must come from the same site, and sending is limited to 3 messages per visitor per 10 minutes and 40 per day. Covered by `tests/notify.test.ts`.
