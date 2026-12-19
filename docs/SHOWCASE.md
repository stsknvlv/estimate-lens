# Estimate Lens: two-minute walkthrough

Live: https://estimate-lens-demo.vercel.app (data is a fictional team; the ClickUp source is a real demo space read through the API).

1. **Open the page, pick ClickUp.** Say what it is in one line: "It compares what the team estimated with what tasks really took."
2. **Headline.** "Tasks take 20% longer than planned": 899h planned, 1158h real, 260h nobody planned for.
3. **Plan your next task.** Move the slider to 8h, pick "Integration". It answers "most likely 14.5h, safe to promise 19.5h". This is the practical output: a number to add to the next estimate.
4. **Three things to know.** Integrations are the biggest blind spot (+83%), legacy code hides extra work (+39%), and the team improved after its retro.
5. **Ask Claude** (once the key is set). Try "Who underestimates the most?". The answer uses only the demo numbers.
6. **Switch to Jira (sample)** to show the same analysis with different wording. Be clear that Jira is sample data.

Honest limits to mention: synthetic team, 132 tasks (sized to ClickUp's free plan), Jira not connected.
