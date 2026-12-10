import dataset from "../data/tasks.json";
import insights from "../data/insights.json";
import type { Dataset } from "../lib/types";
import type { Insights } from "../lib/insights";
import Dashboard from "./dashboard";

// Everything is static: the dataset and the brief are committed JSON files,
// so the page is prerendered at build time and visitors trigger no API calls.
export default function Page() {
  return <Dashboard data={dataset as Dataset} insights={insights as Insights} />;
}
