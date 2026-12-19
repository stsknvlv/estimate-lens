// Syncs the demo dataset (lib/generate.ts) into a real Jira Cloud project, so the demo team
// can be opened inside Jira too. Creates the project (default key ELDEMO) when it does not exist.
// Each demo task becomes a Done issue with its original estimate, labels (type, owner, sprint,
// topical tags) and one worklog for the tracked hours, dated on the day the task was closed.
//
// Resumable: progress is saved to .jira-seed-state.json.
// Usage: npm run jira:seed   (needs JIRA_EMAIL and JIRA_TOKEN in .env.local)

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { generateDataset } from "../lib/generate";
import { adf, jiraClient, loadJiraEnv, minutes, ownerLabel, sprintLabel, typeLabel } from "../lib/jira";

loadJiraEnv();

const KEY = process.env.JIRA_PROJECT_KEY ?? "ELDEMO";
const STATE_FILE = ".jira-seed-state.json";
const jira = jiraClient();
const data = generateDataset();
const state: { keys: Record<string, string>; logged: Record<string, true>; done: Record<string, true> } =
  existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE, "utf8")) : { keys: {}, logged: {}, done: {} };
const save = () => writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
const started = (iso: string) => `${iso}T17:00:00.000+0000`;

async function ensureProject() {
  try {
    await jira("GET", `/rest/api/3/project/${KEY}`);
    console.log(`Project ${KEY} exists.`);
  } catch {
    const me = await jira("GET", "/rest/api/3/myself");
    await jira("POST", "/rest/api/3/project", {
      key: KEY,
      name: `Estimate Lens Demo (${data.team})`,
      projectTypeKey: "software",
      projectTemplateKey: "com.pyxis.greenhopper.jira:gh-simplified-kanban-classic",
      leadAccountId: me.accountId,
      assigneeType: "PROJECT_LEAD",
      description: "Synthetic data for the Estimate Lens portfolio demo.",
    });
    console.log(`Created project ${KEY}.`);
  }
}

async function main() {
  await ensureProject();
  const todo = data.tasks.filter((t) => !state.keys[t.id]);
  for (let i = 0; i < todo.length; i += 40) {
    const batch = todo.slice(i, i + 40);
    const res = await jira("POST", "/rest/api/3/issue/bulk", {
      issueUpdates: batch.map((t) => ({
        fields: {
          project: { key: KEY },
          summary: t.name,
          issuetype: { name: "Task" },
          description: adf(`Owner: ${t.assignee}. Synthetic task for the Estimate Lens demo.`),
          labels: [typeLabel(t.type), ownerLabel(t.assignee), sprintLabel(t.sprint), ...t.tags.map((x) => x.replace(/\s+/g, "-"))],
          timetracking: { originalEstimate: minutes(t.estimateHours) },
        },
      })),
    });
    if (res.errors?.length) throw new Error("Bulk create errors: " + JSON.stringify(res.errors).slice(0, 500));
    res.issues.forEach((issue: any, n: number) => { state.keys[batch[n].id] = issue.key; });
    save();
    console.log(`${Math.min(i + 40, todo.length)}/${todo.length} issues created`);
  }

  let n = 0;
  for (const t of data.tasks) {
    const key = state.keys[t.id];
    if (!state.logged[t.id]) {
      await jira("POST", `/rest/api/3/issue/${key}/worklog?adjustEstimate=leave`, { timeSpentSeconds: Math.round(t.trackedHours * 3600), started: started(t.dateClosed) });
      state.logged[t.id] = true;
      save();
    }
    if (!state.done[t.id]) {
      const { transitions } = await jira("GET", `/rest/api/3/issue/${key}/transitions`);
      const done = transitions.find((x: any) => x.to?.statusCategory?.key === "done");
      if (!done) throw new Error(`No Done transition on ${key}`);
      await jira("POST", `/rest/api/3/issue/${key}/transitions`, { transition: { id: done.id } });
      state.done[t.id] = true;
      save();
    }
    if (++n % 20 === 0) console.log(`${n}/${data.tasks.length} issues logged and closed`);
  }
  console.log(`Done. ${data.tasks.length} issues are in Jira project ${KEY}. Run \`npm run jira:import\` to pull them back.`);
}

main().catch((err) => {
  console.error(err.message);
  console.error("Progress is saved; rerun the command to continue.");
  process.exit(1);
});
