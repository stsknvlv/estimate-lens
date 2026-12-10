// Pushes the synthetic demo dataset (data/tasks.json from `npm run generate:demo`)
// into a real ClickUp workspace, so the demo can be shown inside ClickUp too.
//
// Creates: a space "Estimate Lens Demo" (or uses CLICKUP_SPACE_ID), a folder
// "Pocketly Mobile", one list per sprint, and one closed task per demo task with
// its time estimate, tags and a backdated time entry for the tracked hours.
//
// Resumable: progress is saved to .clickup-seed-state.json, so a rerun after an
// error continues where it stopped. About 2 requests per task, ~7 minutes for 300.
//
// Usage: npm run clickup:seed   (needs CLICKUP_TOKEN in .env.local)

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { generateDataset } from "../lib/generate";
import { clickup, ownerTag, requireEnv, typeTag } from "../lib/clickup";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const STATE_FILE = ".clickup-seed-state.json";
const token = requireEnv("CLICKUP_TOKEN");
const data = generateDataset(); // the original synthetic data, even if tasks.json was re-imported

interface State {
  teamId?: string;
  spaceId?: string;
  folderId?: string;
  lists: Record<number, string>;
  tasks: Record<string, string>; // demo id -> ClickUp id
  timed: Record<string, true>;
}
const state: State = existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE, "utf8")) : { lists: {}, tasks: {}, timed: {} };
const save = () => writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
const ms = (iso: string, hour = 9) => Date.parse(`${iso}T${String(hour).padStart(2, "0")}:00:00Z`);

const TAG_COLORS: Record<string, string> = { legacy: "#b8322a", "third-party": "#e0604a", payments: "#d28e05", hotfix: "#dc3c3d", ui: "#2f7fd9", api: "#6a4ce2", "app-store": "#00a888" };

async function main() {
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
    if (state.lists[sprint.number]) continue;
    const list = await clickup(token, "POST", `/folder/${state.folderId}/list`, {
      name: sprint.name,
      content: `Two-week sprint, ${sprint.start} to ${sprint.end}. Synthetic demo data for Estimate Lens.`,
      start_date: ms(sprint.start),
      due_date: ms(sprint.end, 17),
    });
    state.lists[sprint.number] = list.id;
    save();
  }

  // Closed status of the lists (new spaces use "to do" / "complete" by default).
  const firstList = await clickup(token, "GET", `/list/${state.lists[1]}`);
  const closed = firstList.statuses.find((s: any) => s.type === "closed") ?? firstList.statuses[firstList.statuses.length - 1];

  let done = 0;
  for (const task of data.tasks) {
    if (!state.tasks[task.id]) {
      const created = await clickup(token, "POST", `/list/${state.lists[task.sprint]}/task`, {
        name: task.name,
        markdown_description: `**Owner:** ${task.assignee}\n\nSynthetic task generated for the Estimate Lens demo.`,
        tags: [typeTag(task.type), ownerTag(task.assignee), ...task.tags],
        time_estimate: Math.round(task.estimateHours * 3600000),
        status: closed.status,
      });
      state.tasks[task.id] = created.id;
      save();
    }
    if (!state.timed[task.id]) {
      const duration = Math.round(task.trackedHours * 3600000);
      await clickup(token, "POST", `/team/${state.teamId}/time_entries`, {
        tid: state.tasks[task.id],
        start: ms(task.dateClosed, 17) - duration,
        duration,
        // No description or billable flag: those count as "advanced time tracking",
        // which the free plan caps at 40 uses.
      });
      state.timed[task.id] = true;
      save();
    }
    done++;
    if (done % 25 === 0) console.log(`${done}/${data.tasks.length} tasks`);
  }

  console.log(`Done. ${data.tasks.length} tasks are in ClickUp. Run \`npm run clickup:import\` to pull them back.`);
}

main().catch((err) => {
  console.error(err.message);
  console.error("Progress is saved; rerun the command to continue.");
  process.exit(1);
});
