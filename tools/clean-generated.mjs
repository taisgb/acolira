import { rm } from "node:fs/promises";
import { resolve } from "node:path";

const roots = [
  "apps/web/.next",
  "apps/web/.next-beta-validation",
  "apps/web/playwright-report",
  "apps/web/test-results",
  "apps/mobile/.expo",
  ".expo-beta-export",
  ".expo-beta-export-ios",
  ".pnpm-store",
  "coverage",
  "test-results",
];

for (const target of roots) {
  const absolute = resolve(process.cwd(), target);
  await rm(absolute, { recursive: true, force: true });
  process.stdout.write(`removed (if present): ${target}\n`);
}
