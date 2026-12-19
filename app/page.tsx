import clickup from "../data/tasks.clickup.json";
import jira from "../data/tasks.jira.json";
import insights from "../data/insights.json";
import type { Dataset } from "../lib/types";
import type { Insights } from "../lib/insights";
import Dashboard, { type Source } from "./dashboard";

// Everything is static: the datasets and the brief are committed JSON files,
// so the page is prerendered at build time and visitors trigger no API calls.
// The same fictional team (132 closed tasks, identical numbers) is kept in each tool.
const sources: Source[] = [
  {
    id: "clickup",
    label: "ClickUp",
    tool: "ClickUp",
    note: "A real demo space in ClickUp, read back through the ClickUp API.",
    data: clickup as Dataset,
  },
  {
    id: "jira",
    label: "Jira",
    tool: "Jira",
    note: "A real Jira Cloud project, read back through the Jira API.",
    data: jira as Dataset,
  },
];

export default function Page() {
  return <Dashboard sources={sources} insights={insights as Insights} />;
}
