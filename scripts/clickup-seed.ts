// Syncs the demo dataset (lib/generate.ts) into a real ClickUp workspace, so
// the demo team can be opened inside ClickUp too.
//
// Creates or reuses: a space "Estimate Lens Demo" (or CLICKUP_SPACE_ID), a
// folder "Pocketly Mobile" and one list per sprint. Each demo task becomes a
// closed task with its time estimate, tags and a time entry for the tracked
// hours. Tasks that already exist are updated in place: estimate, owner tag
// and sprint list. Time entries are never edited, because ClickUp's free plan
// locks them once the time tracking allowance is used up; the demo dataset is
// built so its tracked hours match the entries already in ClickUp.
//
// Resumable: progress is saved to .clickup-seed-state.json.
//
// Usage: npm run clickup:seed   (needs CLICKUP_TOKEN in .env.local)

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { POOL_SIZE, generateDataset, generateWorkPool } from "../lib/generate";
import { V3, clickup, ownerTag, requireEnv, typeTag } from "../lib/clickup";
import type { Task } from "../lib/types";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const STATE_FILE = ".clickup-seed-state.json";
const token = requireEnv("CLICKUP_TOKEN");
const data = generateDataset();

interface Synced {
  sprint: number;
  assignee: string;
  estimateHours: number;
}
interface State {
  teamId?: string;
  spaceId?: string;
  folderId?: string;
  lists: Record<number, string>;
  tasks: Record<string, string>; // demo id -> ClickUp id
  timed: Record<string, true>;
  synced?: Record<string, Synced>; // what each ClickUp task currently holds
  listsSynced?: boolean;
}
const state: State = existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE, "utf8")) : { lists: {}, tasks: {}, timed: {} };
state.synced ??= {};
const save = () => writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
const ms = (iso: string, hour = 9) => Date.parse(`${iso}T${String(hour).padStart(2, "0")}:00:00Z`);

// Tasks created by the first version of the seed hold the frozen pool's values.
const pool = new Map(generateWorkPool().tasks.map((t) => [t.id, t]));
const current = (id: string): Synced => {
  const known = state.synced![id];
  if (known) return known;
  const p = pool.get(id)!;
  return { sprint: p.sprint, assignee: p.assignee, estimateHours: p.estimateHours };
};

const TAG_COLORS: Record<string, string> = { legacy: "#b8322a", "third-party": "#e0604a", payments: "#d28e05", hotfix: "#dc3c3d", ui: "#2f7fd9", api: "#6a4ce2", "app-store": "#00a888" };
const description = (t: Task) => `**Owner:** ${t.assignee}\n\nSynthetic task generated for the Estimate Lens demo.`;

async function setup() {
  if (!state.teamId) {
    const { teams } = await clickup(token, "GET", "/team");
    const wanted = process.env.CLICKUP_TEAM_ID;
    const team = wanted ? teams.find((t: any) => t.id === wanted) : teams[0];
    if (!team) throw new Error("No ClickUp workspace found for this token.");
    state.teamId = team.id;
    console.log(`Workspace: ${team.name} (${team.id})`);
    save();
  }
  if (!state.spaceId) {
    if (process.env.CLICKUP_SPACE_ID) state.spaceId = process.env.CLICKUP_SPACE_ID;
    else {
      const space = await clickup(token, "POST", `/team/${state.teamId}/space`, {
        name: "Estimate Lens Demo",
        multiple_assignees: false,
        features: { time_tracking: { enabled: true }, time_estimates: { enabled: true }, tags: { enabled: true } },
      });
      state.spaceId = space.id;
      console.log(`Created space ${space.id}`);
    }
    save();
    const tags = new Set(data.tasks.flatMap((t) => [...t.tags, typeTag(t.type), ownerTag(t.assignee)]));
    for (const name of tags) {
      const bg = TAG_COLORS[name] ?? (name.startsWith("owner-") ? "#69655d" : "#1b1a17");
      await clickup(token, "POST", `/space/${state.spaceId}/tag`, { tag: { name, tag_fg: "#ffffff", tag_bg: bg } }).catch(() => undefined);
    }
  }
  if (!state.folderId) {
    const folder = await clickup(token, "POST", `/space/${state.spaceId}/folder`, { name: data.team });
    state.folderId = folder.id;
    save();
  }
  for (const sprint of data.sprints) {
    const body = {
      name: sprint.name,
      content: `One-week sprint, ${sprint.start} to ${sprint.end}. Synthetic demo data for Estimate Lens.`,
      due_date: ms(sprint.end, 17),
    };
    if (!state.lists[sprint.number]) {
      const list = await clickup(token, "POST", `/folder/${state.folderId}/list`, { ...body, start_date: ms(sprint.start) });
      state.lists[sprint.number] = list.id;
      save();
    } else if (!state.listsSynced) {
      await clickup(token, "PUT", `/list/${state.lists[sprint.number]}`, body);
    }
  }
  state.listsSynced = true;
  save();
}

async function main() {
  await setup();
  const wanted = new Set(data.tasks.map((t) => t.id));

  // Remove tasks this script created earlier that are no longer in the demo.
  for (const [demoId, clickupId] of Object.entries(state.tasks)) {
    if (wanted.has(demoId)) continue;
    await clickup(token, "DELETE", `/task/${clickupId}`).catch((e) => console.warn(`delete ${clickupId}: ${e.message}`));
    delete state.tasks[demoId];
    delete state.timed[demoId];
    delete state.synced![demoId];
    save();
    console.log(`Removed task ${clickupId}`);
  }

  const firstList = await clickup(token, "GET", `/list/${state.lists[1]}`);
  const closed = firstList.statuses.find((s: any) => s.type === "closed") ?? firstList.statuses[firstList.statuses.length - 1];

  let done = 0;
  for (const task of data.tasks) {
    const cuId = state.tasks[task.id];
    if (!cuId) {
      // Fresh workspace: create the task and its time entry.
      const created = await clickup(token, "POST", `/list/${state.lists[task.sprint]}/task`, {
        name: task.name,
        markdown_description: description(task),
        tags: [typeTag(task.type), ownerTag(task.assignee), ...task.tags],
        time_estimate: Math.round(task.estimateHours * 3600000),
        status: closed.status,
      });
      state.tasks[task.id] = created.id;
      state.synced![task.id] = { sprint: task.sprint, assignee: task.assignee, estimateHours: task.estimateHours };
      save();
    } else {
      const now = current(task.id);
      if (now.estimateHours !== task.estimateHours || now.assignee !== task.assignee) {
        await clickup(token, "PUT", `/task/${cuId}`, {
          time_estimate: Math.round(task.estimateHours * 3600000),
          markdown_content: description(task),
        });
      }
      if (now.assignee !== task.assignee) {
        await clickup(token, "DELETE", `/task/${cuId}/tag/${encodeURIComponent(ownerTag(now.assignee))}`).catch(() => undefined);
        await clickup(token, "POST", `/task/${cuId}/tag/${encodeURIComponent(ownerTag(task.assignee))}`);
      }
      if (now.sprint !== task.sprint) {
        await clickup(token, "PUT", `${V3}/workspaces/${state.teamId}/tasks/${cuId}/home_list/${state.lists[task.sprint]}`);
      }
      state.synced![task.id] = { sprint: task.sprint, assignee: task.assignee, estimateHours: task.estimateHours };
      save();
    }

    if (!state.timed[task.id]) {
      // Plain time entry: a description or billable flag would count as
      // "advanced time tracking", which the free plan caps at 40 uses.
      const duration = Math.round(task.trackedHours * 3600000);
      await clickup(token, "POST", `/team/${state.teamId}/time_entries`, {
        tid: state.tasks[task.id],
        start: ms(task.dateClosed, 17) - duration,
        duration,
      });
      state.timed[task.id] = true;
      save();
    }
    done++;
    if (done % 20 === 0) console.log(`${done}/${data.tasks.length} tasks synced`);
  }

  console.log(`Done. ${data.tasks.length} tasks are in ClickUp (${POOL_SIZE} expected). Run \`npm run clickup:import\` to pull them back.`);
}

main().catch((err) => {
  console.error(err.message);
  console.error("Progress is saved; rerun the command to continue.");
  process.exit(1);
});
