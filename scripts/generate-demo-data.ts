// Writes the deterministic synthetic dataset to data/tasks.json.
// Usage: npm run generate:demo
import { writeFileSync } from "node:fs";
import { generateDataset } from "../lib/generate";

const dataset = generateDataset();
writeFileSync("data/tasks.json", JSON.stringify(dataset, null, 2) + "\n");
console.log(`Wrote ${dataset.tasks.length} tasks across ${dataset.sprints.length} sprints to data/tasks.json`);
