import { handleAsk } from "../../../lib/claude";
import { buildFacts } from "../../../lib/insights";
import type { Dataset } from "../../../lib/types";
import clickup from "../../../data/tasks.clickup.json";
import jira from "../../../data/tasks.jira.json";

export const POST = (request: Request) =>
  handleAsk(request, (source) => {
    const data = (source === "jira" ? jira : clickup) as Dataset;
    return JSON.stringify({
      tool: source === "jira" ? "Jira" : "ClickUp",
      team: data.team,
      people: data.people,
      note: "A factor or multiplier of 1.2 means tasks took 20% longer than estimated.",
      facts: buildFacts(data),
    });
  });
