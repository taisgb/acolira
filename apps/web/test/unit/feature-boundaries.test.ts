import { readdirSync, readFileSync, existsSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { expect, it } from "vitest";

const src = path.resolve("src");
function files(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const target = path.join(directory, entry.name);
    return entry.isDirectory() ? files(target) : /\.tsx?$/.test(entry.name) ? [target] : [];
  });
}
function dependencies(file: string) {
  const ast = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  return ast.statements.flatMap(statement => {
    if (!(ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement)) || !statement.moduleSpecifier || !ts.isStringLiteral(statement.moduleSpecifier)) return [];
    const specifier = statement.moduleSpecifier.text;
    if (!specifier.startsWith("@/") && !specifier.startsWith(".")) return [];
    const target = specifier.startsWith("@/") ? path.join(src, specifier.slice(2)) : path.resolve(path.dirname(file), specifier);
    return ["", ".ts", ".tsx", "/index.ts", "/index.tsx"].map(suffix => target + suffix).filter(existsSync);
  });
}
it("features, app and shared never depend on legacy compatibility components", () => {
  const violations = ["features", "app", "shared"].flatMap(area => files(path.join(src, area))).flatMap(file => dependencies(file).filter(target => path.relative(src, target).replaceAll("\\", "/").startsWith("components/")).map(target => `${path.relative(src, file)} -> ${path.relative(src, target)}`));
  expect(violations).toEqual([]);
});
it("shared UI and utilities do not depend on features or app composition", () => {
  const violations = files(path.join(src, "shared")).flatMap(file => dependencies(file).filter(target => /^(features|app)\//.test(path.relative(src, target).replaceAll("\\", "/"))).map(target => `${path.relative(src, file)} -> ${path.relative(src, target)}`));
  expect(violations).toEqual([]);
});
