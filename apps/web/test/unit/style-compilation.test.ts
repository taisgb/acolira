import { readdirSync, readFileSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { expect, it } from "vitest";

const next = createRequire(realpathSync(path.resolve("node_modules/next/package.json")));
const postcss = next("postcss");
const local = next("next/dist/compiled/postcss-modules-local-by-default");
function files(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? files(file) : [file];
  });
}

it("every colocated stylesheet compiles under the installed Next CSS Modules pure mode", () => {
  const modules = files("src").filter(file => file.endsWith(".module.css"));
  expect(modules.length).toBeGreaterThan(0);
  for (const stylesheet of modules) expect(() => postcss([local({ mode: "pure" })])
    .process(readFileSync(stylesheet, "utf8"), { from: stylesheet }).sync(), stylesheet).not.toThrow();
});
