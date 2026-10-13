import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../..");
const catalog = ["library-v03.json", "library-v11.json"].flatMap(file => JSON.parse(readFileSync(resolve(root, `apps/api/catalog/${file}`), "utf8")));
const supportedFields = new Set(["text", "number", "boolean", "choice", "emotion", "date_time", "reference", "list", "object"]);
const usedFields = new Set();
const usedComponents = new Set();
let steps = 0;

function visit(field) {
  usedFields.add(field.kind);
  if (field.kind === "list") visit(field.item);
  if (field.kind === "object") for (const item of field.fields) visit(item.field);
}
for (const tool of catalog) {
  for (const assignment of tool.assignmentFields ?? []) visit(assignment.field);
  for (const step of tool.steps ?? []) {
    steps += 1;
    usedComponents.add(step.type);
    if (step.config?.answer) visit(step.config.answer);
  }
}
const unsupported = [...usedFields].filter((kind) => !supportedFields.has(kind));
if (unsupported.length) {
  console.error(`Campos declarativos sem renderer mobile: ${unsupported.join(", ")}`);
  process.exit(1);
}
console.log(`mobile_tool_renderer tools=${catalog.length} steps=${steps} field_kinds=${[...usedFields].sort().join(",")} components=${usedComponents.size} unsupported=0`);
