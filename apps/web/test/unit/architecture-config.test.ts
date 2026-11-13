import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { ESLint } from "eslint";
import { beforeAll, expect, it } from "vitest";
import { cn } from "../../src/shared/lib/utils";

it("the component generator targets existing canonical shared modules", () => {
  const config = JSON.parse(readFileSync("components.json", "utf8"));
  expect(config.aliases).toEqual({
    components: "@/shared/ui", ui: "@/shared/ui", utils: "@/shared/lib/utils",
    lib: "@/shared/lib", hooks: "@/shared/hooks",
  });
  for (const alias of Object.values(config.aliases) as string[]) {
    const destination = path.resolve("src", alias.slice(2));
    expect(existsSync(destination) || existsSync(`${destination}.ts`), alias).toBe(true);
  }
  expect(cn("p-2", "p-4", false)).toBe("p-4");
  // Keep Next/Tailwind integration intact; no generator execution or network access.
  expect(config.tailwind.css).toBe("src/app/globals.css");
});

const eslint = new ESLint({ cwd: process.cwd() });

// Load the full Next/TypeScript lint configuration once, outside fixture timeouts.
beforeAll(async () => {
  await eslint.calculateConfigForFile("src/shared/ui/Example.tsx");
}, 30_000);

async function restricted(filePath: string, source: string) {
  const [result] = await eslint.lintText(source, { filePath });
  expect(result.messages.filter(message => message.fatal), source).toEqual([]);
  return result.messages.filter(message => message.ruleId === "no-restricted-imports");
}

it.each(["src/features/example/components/Card.tsx", "src/app/example/page.tsx", "src/shared/ui/Card.tsx"])(
  "ESLint blocks legacy aliases in %s", async file => {
    expect(await restricted(file, 'export { Button } from "@/components/ui/button";')).toHaveLength(1);
  },
);

it.each(["@/features/example/model", "@/app/_components/Shell", "../../features/example/model", "../../app/_components/Shell"])(
  "ESLint blocks shared dependencies on %s", async dependency => {
    expect(await restricted("src/shared/ui/Example.tsx", `export * from "${dependency}";`)).toHaveLength(1);
  },
);

it("ESLint allows canonical composition and existing compatibility exports", async () => {
  for (const [file, source] of [
    ["src/features/example/screens/Example.tsx", 'export { Button } from "@/shared/ui/Button/Button";'],
    ["src/app/example/page.tsx", 'export { Example } from "@/features/example/screens/Example";'],
    ["src/shared/ui/Example.tsx", 'export { cn } from "@/shared/lib/utils";'],
    ["src/components/ui/button.tsx", 'export * from "@/shared/ui/Button/Button";'],
  ]) {
    expect(await restricted(file, source), file).toEqual([]);
  }
});
