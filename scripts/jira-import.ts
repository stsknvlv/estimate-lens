// Pulls Done issues from a Jira project and writes them in the app's dataset format.
// Uses original estimate, time spent, labels and worklog dates. Owner, type and sprint come from
// "owner-<name>", "type-<type>" and "sprint-<n>" labels (the seed adds them).
//
// Usage: npm run jira:import [-- --out data/tasks.jira.json]

import { existsSync } from "node:fs";
import { TASK_TYPES, type Dataset, type Task, type TaskType } from "../lib/types";
import { DEMO_TEAM, generateDataset } from "../lib/generate";
import { jiraClient, loadJiraEnv } from "../lib/jira";

loadJiraEnv();

const KEY = process.env.JIRA_PROJECT_KEY ?? "ELDEMO";
const SITE = (process.env.JIRA_SITE ?? "https://stsknvlv.atlassian.net").replace(/\/$/, "");
const outArg = process.argv.indexOf("--out");
const OUT = outArg > -1 ? process.argv[outArg + 1] : "data/tasks.jira.json";
const jira = jiraClient();
const KNOWN_PEOPLE = ["Maya Chen", "Leo Park", "Priya Nair", "Tomás Silva", "Anna Kowalski", "Jonah Reed"];
const ownerFromLabel = (label: string) => {
  const first = label.replace("owner-", "");
  return KNOWN_PEOPLE.find((p) => p.split(" ")[0].normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase() === first) ?? first;
};
const hours = (seconds: number | null | undefined) => Math.round(((seconds ?? 0) / 3600) * 100) / 100;

async function main() {
  const issues: any[] = [];
  let token: string | undefined;
  do {
    const q = new URLSearchParams({ jql: `project = ${KEY} AND statusCategory = Done ORDER BY key ASC`, fields: "summary,labels,timetracking,timespent,worklog", maxResults: "100" });
    if (token) q.set("nextPageToken", token);
    const page = await jira("GET", `/rest/api/3/search/jql?${q}`);
    issues.push(...page.issues);
    token = page.nextPageToken;
  } while (token);

  const tasks: Task[] = [];
  for (const issue of issues) {
    const f = issue.fields;
    const estimate = hours(f.timetracking?.originalEstimateSeconds);
    const tracked = hours(f.timespent ?? f.timetracking?.timeSpentSeconds);
    if (!estimate || !tracked) continue;
    const labels: string[] = f.labels ?? [];
    const typeName = labels.find((x) => x.startsWith("type-"))?.slice(5) as TaskType | undefined;
    const owner = labels.find((x) => x.startsWith("owner-"));
    const sprint = Number(labels.find((x) => x.startsWith("sprint-"))?.slice(7) ?? 1);
    let worklogs = f.worklog?.worklogs ?? [];
    if ((f.worklog?.total ?? 0) > worklogs.length) worklogs = (await jira("GET", `/rest/api/3/issue/${issue.key}/worklog`)).worklogs;
    const last = worklogs.map((w: any) => String(w.started).slice(0, 10)).sort().pop() ?? "";
    tasks.push({
      id: issue.key,
      name: f.summary,
      type: typeName && TASK_TYPES.includes(typeName) ? typeName : "feature",
      tags: labels.filter((x) => !/^(type|owner|sprint)-/.test(x)).sort(),
      assignee: owner ? ownerFromLabel(owner) : "Unassigned",
      sprint,
      estimateHours: estimate,
      trackedHours: tracked,
      dateClosed: last,
      url: `${SITE}/browse/${issue.key}`,
    });
  }

  const dataset: Dataset = {
    source: "jira",
    team: DEMO_TEAM,
    workspace: "Jira Cloud site",
    generatedAt: new Date().toISOString().slice(0, 10),
    sprints: generateDataset().sprints,
    people: [...new Set(tasks.map((t) => t.assignee))].sort(),
    tasks,
  };
  writeFileSync(OUT, JSON.stringify(dataset, null, 2) + "\n");
  console.log(`Wrote ${tasks.length} issues to ${OUT}.`);
}
import { writeFileSync } from "node:fs";
main().catch((err) => { console.error(err.message); process.exit(1); });
