import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { expect, it } from 'vitest';
const root = fileURLToPath(new URL('../../src/', import.meta.url));
function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? files(path.join(dir, entry.name)) : entry.name.endsWith('.ts') ? [path.join(dir, entry.name)] : []);
}
it('keeps runtime dependencies acyclic and repositories independent of HTTP routes', () => {
  const graph = new Map<string, string[]>();
  const violations: string[] = [];
  for (const file of files(root)) {
    const ast = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    const deps: string[] = [];
    for (const node of ast.statements) {
      if (!(ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) || !node.moduleSpecifier || !ts.isStringLiteral(node.moduleSpecifier)) continue;
      if (ts.isImportDeclaration(node) && node.importClause?.isTypeOnly || ts.isExportDeclaration(node) && node.isTypeOnly) continue;
      const specifier = node.moduleSpecifier.text;
      if (!specifier.startsWith('.')) continue;
      const target = path.resolve(path.dirname(file), specifier.replace(/\.js$/, '.ts'));
      deps.push(target);
      if (file.endsWith('repository.ts') && target.endsWith('routes.ts')) violations.push(path.relative(root, file));
    }
    graph.set(file, deps);
  }
  const visited = new Set<string>(), active = new Set<string>();
  function visit(file: string, trail: string[]) {
    if (active.has(file)) { violations.push([...trail, file].map(f => path.relative(root, f)).join(' -> ')); return; }
    if (visited.has(file)) return;
    active.add(file);
    for (const dependency of graph.get(file) ?? []) visit(dependency, [...trail, file]);
    active.delete(file); visited.add(file);
  }
  for (const file of graph.keys()) visit(file, []);
  expect(violations).toEqual([]);
});
