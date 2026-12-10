// Pulls closed tasks from ClickUp and writes them in the app's dataset format.
//
// Reads every list in one folder (CLICKUP_FOLDER_ID, or the folder created by
// clickup:seed). Each list is treated as a sprint. Works for any team folder
// that uses time estimates and time tracking: the owner is taken from the
// first assignee, or from an "owner-<name>" tag, and the task type from a
// "type-<type>" tag (defaults to "feature").
//
// Usage: npm run clickup:import [-- --out data/tasks.json]

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { clickup, requireEnv } from "../lib/clickup";
import { TASK_TYPES, type Dataset, type Sprint, type Task, type TaskType } from "../lib/types";
import { DEMO_TEAM } from "../lib/generate";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const token = requireEnv("CLICKUP_TOKEN");
const outArg = process.argv.indexOf("--out");
const OUT = outArg > -1 ? process.argv[outArg + 1] : "data/tasks.clickup.json";
const seedState = existsSync(".clickup-seed-state.json") ? JSON.parse(readFileSync(".clickup-seed-state.json", "utf8")) : {};
const folderId = process.env.CLICKUP_FOLDER_ID ?? seedState.folderId;
if (!folderId) {
  console.error("Set CLICKUP_FOLDER_ID in .env.local or run `npm run clickup:seed` first.");
  process.exit(1);
}

const iso = (msValue: string | number | null) => (msValue ? new Date(Number(msValue)).toISOString().slice(0, 10) : "");
const hours = (msValue: number | null | undefined) => Math.round(((msValue ?? 0) / 3600000) * 100) / 100;

// Owner tags only keep the first name; map them back to the full demo names when possible.
const KNOWN_PEOPLE = ["Maya Chen", "Leo Park", "Priya Nair", "Tomás Silva", "Anna Kowalski", "Jonah Reed"];
const ownerFromTag = (tag: string) => {
  const first = tag.replace("owner-", "");
  return KNOWN_PEOPLE.find((p) => p.split(" ")[0].normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase() === first) ?? first;
};

async function main() {
  const folder = await clickup(token, "GET", `/folder/${folderId}`);
  const lists = [...folder.lists].sort((a: any, b: any) => Number(a.orderindex) - Number(b.orderindex));

  const sprints: Sprint[] = [];
  const tasks: Task[] = [];
  let workspace = "";

  for (const [i, list] of lists.entries()) {
    const number = Number(/(\d+)/.exec(list.name)?.[1] ?? i + 1);
    sprints.push({ number, name: list.name, start: iso(list.start_date), end: iso(list.due_date) });

    for (let page = 0; ; page++) {
      const { tasks: batch, last_page } = await clickup(token, "GET", `/list/${list.id}/task?include_closed=true&subtasks=true&page=${page}`);
      for (const t of batch) {
        if (t.status?.type !== "closed" && t.status?.type !== "done") continue;
        const estimate = hours(t.time_estimate);
        // Some list responses omit time_spent; the single-task endpoint always has it.
        const spent = t.time_spent ?? (await clickup(token, "GET", `/task/${t.id}`)).time_spent;
        const tracked = hours(spent);
        if (!estimate || !tracked) continue; // nothing to compare
        workspace ||= t.team_id;

        const tagNames: string[] = t.tags.map((x: any) => x.name);
        const typeName = tagNames.find((x) => x.startsWith("type-"))?.slice(5) as TaskType | undefined;
        const ownerTagName = tagNames.find((x) => x.startsWith("owner-"));
        tasks.push({
          id: t.id,
          name: t.name,
          type: typeName && TASK_TYPES.includes(typeName) ? typeName : "feature",
          tags: tagNames.filter((x) => !x.startsWith("type-") && !x.startsWith("owner-")).sort(),
          assignee: t.assignees?.[0]?.username ?? (ownerTagName ? ownerFromTag(ownerTagName) : "Unassigned"),
          sprint: number,
          estimateHours: estimate,
          trackedHours: tracked,
          dateClosed: iso(t.date_closed ?? t.date_done),
          url: t.url,
        });
      }
      if (last_page || batch.length === 0) break;
    }
    console.log(`${list.name}: ${tasks.filter((t) => t.sprint === number).length} closed tasks with estimate and tracked time`);
  }

  const dataset: Dataset = {
    source: "clickup",
    team: folder.name === DEMO_TEAM ? DEMO_TEAM : folder.name,
    workspace: "ClickUp workspace",
    generatedAt: new Date().toISOString().slice(0, 10),
    sprints: sprints.sort((a, b) => a.number - b.number),
    people: [...new Set(tasks.map((t) => t.assignee))].sort(),
    tasks,
  };
  writeFileSync(OUT, JSON.stringify(dataset, null, 2) + "\n");
  console.log(`Wrote ${tasks.length} tasks to ${OUT} (workspace ${workspace}).`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
