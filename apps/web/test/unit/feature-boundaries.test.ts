import { readdirSync, readFileSync, existsSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { expect, it } from "vitest";

const src = path.resolve("src");
const posix = (file: string) => file.replaceAll("\\", "/");

function files(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const target = path.join(directory, entry.name);
    return entry.isDirectory() ? files(target) : [target];
  });
}
// Inspect source without importing application code or executing lazy imports.
function specifiers(file: string, source = readFileSync(file, "utf8")): string[] {
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const result: string[] = [];
  function visit(node: ts.Node) {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      result.push(node.moduleSpecifier.text);
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteral(node.argument.literal)) {
      result.push(node.argument.literal.text);
    } else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference) && node.moduleReference.expression && ts.isStringLiteral(node.moduleReference.expression)) {
      result.push(node.moduleReference.expression.text);
    } else if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(node.expression) && node.expression.text === "require"))) {
      const argument = node.arguments[0];
      if (argument && ts.isStringLiteralLike(argument)) result.push(argument.text);
    }
    ts.forEachChild(node, visit);
  }
  visit(ast);
  return result;
}

function target(file: string, specifier: string) {
  if (specifier.startsWith("@/")) return path.resolve(src, specifier.slice(2));
  if (specifier.startsWith(".")) return path.resolve(path.dirname(file), specifier);
  return undefined;
}

const sources = ["features", "app", "shared"].flatMap(area => files(path.join(src, area))).filter(file => /\.tsx?$/.test(file));

function violations(input: string[], forbidden: (destination: string) => boolean) {
  return input.flatMap(file => specifiers(file).flatMap(specifier => {
    const destination = target(file, specifier);
    return destination && forbidden(destination) ? [`${posix(path.relative(src, file))} -> ${specifier}`] : [];
  }));
}

it("features, app and shared never depend on legacy compatibility components", () => {
  // Check paths even when the target does not yet exist (including lazy imports).
  expect(violations(sources, destination => /^components(?:\/|$)/.test(posix(path.relative(src, destination))))).toEqual([]);
});

it("shared UI and utilities do not depend on features or app composition", () => {
  expect(violations(sources.filter(file => file.startsWith(path.join(src, "shared") + path.sep)), destination => /^(features|app)(?:\/|$)/.test(posix(path.relative(src, destination))))).toEqual([]);
});

it("Web sources never import implementations from another application", () => {
  const apps = path.resolve("..");
  const allSources = files(src).filter(file => /\.tsx?$/.test(file));
  expect(violations(allSources, destination => /^(mobile|api|admin)(?:\/|$)/.test(posix(path.relative(apps, destination))))).toEqual([]);
});

it("legacy components remain compatibility exports instead of new UI implementations", () => {
  const errors = (existsSync(path.join(src, "components")) ? files(path.join(src, "components")) : []).filter(file => /\.tsx?$/.test(file)).flatMap(file => {
    const ast = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
    return ast.statements.filter(node => !ts.isImportDeclaration(node) && !ts.isExportDeclaration(node) &&
      !(ts.isExpressionStatement(node) && ts.isStringLiteral(node.expression) && node.expression.text === "use client"))
      .map(() => posix(path.relative(src, file)));
  });
  expect(errors).toEqual([]);
});

it("screens and generated hooks/UI do not gain a second canonical root", () => {
  expect(["screens", "ui", "hooks"].filter(area => existsSync(path.join(src, area)))).toEqual([]);
});

it("boundary inspection includes reexports, lazy imports, import types and require", () => {
  expect(specifiers("fixture.tsx", `
    import { Button } from "@/shared/ui/Button/Button";
    export * from "../../components/example";
    const lazy = () => import("@/components/missing");
    type Model = import("@/features/example/model").Model;
    const legacy = require("@/components/other");
    const template = () => import(\`../app/example\`);
    import old = require("@/components/old");
  `)).toEqual([
    "@/shared/ui/Button/Button", "../../components/example", "@/components/missing",
    "@/features/example/model", "@/components/other", "../app/example", "@/components/old",
  ]);
});

// Exact existing owner-to-module pairs; remove each entry when its feature migrates.
const legacyStyles: Record<string, string> = {};

function colocatedStyle(file: string, specifier: string) {
  const destination = target(file, specifier);
  if (!destination || !file.endsWith(".tsx") || path.dirname(destination) !== path.dirname(file)) return false;
  const legacy = legacyStyles[posix(path.relative(src, file))];
  if (legacy) return posix(path.relative(src, destination)) === legacy;
  const expected = file.replace(/\.tsx$/, ".module.css");
  return destination === expected && specifier === `./${path.basename(expected)}`;
}

it.each([
  ["features/example/components/Card.tsx", "./Card.module.css", true],
  ["shared/ui/Card.tsx", "./Card.module.css", true],
  ["shared/ui/Card.tsx", "./Other.module.css", false],
  ["shared/ui/Card.tsx", "../Card.module.css", false],
  ["shared/ui/Card.tsx", "@/shared/ui/Card.module.css", false],
  ["shared/ui/Card.tsx", "./Card.css", false],
  ["shared/ui/Card.ts", "./Card.module.css", false],
  ["features/goals/components/GoalEvolution.tsx", "./GoalEvolution.module.css", true],
] as const)("style convention: %s imports %s (%s)", (file, specifier, allowed) => {
  expect(colocatedStyle(path.resolve(src, file), specifier)).toBe(allowed);
});

it("feature and shared CSS Modules are colocated, named after and imported by their TSX owner", () => {
  const styledSources = sources.filter(file => /^(features|shared)\//.test(posix(path.relative(src, file))));
  const imported = new Set<string>();
  const errors: string[] = [];
  for (const file of styledSources) {
    for (const specifier of specifiers(file).filter(value => value.endsWith(".css"))) {
      const destination = target(file, specifier);
      if (!colocatedStyle(file, specifier) || !destination || !existsSync(destination)) {
        errors.push(`${posix(path.relative(src, file))} -> ${specifier}`);
      }
      if (destination) imported.add(destination);
    }
  }
  const modules = ["features", "shared"].flatMap(area => files(path.join(src, area))).filter(file => file.endsWith(".module.css"));
  expect(errors).toEqual([]);
  expect(modules.filter(file => !imported.has(file)).map(file => posix(path.relative(src, file)))).toEqual([]);
});

it("features do not import route composition", () => {
  expect(violations(sources.filter(file => file.startsWith(path.join(src, "features") + path.sep)), destination => /^app(?:\/|$)/.test(posix(path.relative(src, destination))))).toEqual([]);
});

it("client entry graphs cannot reach BFF routes, gateway, Node or server-only modules", () => {
  const all = files(src).filter(file => /\.tsx?$/.test(file));
  const clientEntries = all.filter(file => /^\s*["']use client["'];/.test(readFileSync(file, "utf8")));
  const visited = new Set<string>(), errors: string[] = [];
  function visit(file: string) {
    if (visited.has(file)) return;
    visited.add(file);
    for (const specifier of specifiers(file)) {
      if (/^(node:|server-only$|next\/headers$)/.test(specifier)) {
        errors.push(`${posix(path.relative(src, file))} -> ${specifier}`);
      }
      const destination = target(file, specifier);
      if (!destination) continue;
      const relative = posix(path.relative(src, destination));
      if (/^(app\/api(?:\/|$)|lib\/gateway(?:\.|$))/.test(relative)) {
        errors.push(`${posix(path.relative(src, file))} -> ${specifier}`);
        continue;
      }
      const resolved = [destination, `${destination}.ts`, `${destination}.tsx`, path.join(destination, "index.ts"), path.join(destination, "index.tsx")]
        .find(candidate => all.includes(candidate));
      if (resolved) visit(resolved);
    }
  }
  clientEntries.forEach(visit);
  expect(clientEntries.length).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});
