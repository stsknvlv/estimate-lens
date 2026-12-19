// Shared data model. Field names follow the ClickUp task API where possible,
// with time converted from milliseconds to hours for readability.

export type TaskType = "feature" | "bug" | "chore" | "integration" | "spike";

export const TASK_TYPES: TaskType[] = ["feature", "bug", "chore", "integration", "spike"];

export interface Sprint {
  number: number;
  name: string;
  start: string; // ISO date
  end: string; // ISO date
}

export interface Task {
  id: string; // ClickUp task id
  name: string;
  type: TaskType;
  tags: string[]; // topical tags only (type and owner are separate fields)
  assignee: string;
  sprint: number;
  estimateHours: number; // ClickUp time_estimate
  trackedHours: number; // ClickUp time_spent
  dateClosed: string; // ISO date
  url?: string;
}

export interface Dataset {
  source: "synthetic" | "clickup" | "jira";
  team: string;
  workspace: string;
  generatedAt: string;
  sprints: Sprint[];
  people: string[];
  tasks: Task[];
}
