#!/usr/bin/env node
/**
 * Acolira / Etapa 01 — inventário de dependências (somente leitura).
 * Não altera código, banco, estilos, lockfile ou configurações.
 * Escreve somente em .acolira-backups/architecture-baseline/.
 * Node 24+, sem dependências externas.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const args = process.argv.slice(2);
const rootFlag = args.indexOf('--root');
const root = path.resolve(rootFlag >= 0 ? (args[rootFlag + 1] || '.') : process.cwd());
const relevant = [
  'apps/web/src', 'apps/web/test',
  'apps/mobile/src', 'apps/mobile/app',
  'apps/api/src', 'packages/contracts/src',
];
const extensions = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.css', '.json'];
const sourceExtensions = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.css']);
const assetExtensions = new Set(['.png', '.jpg', '.jpeg', '.svg', '.webp', '.gif', '.mp3', '.wav', '.m4a', '.ttf', '.otf', '.woff', '.woff2']);
const excludedDirs = new Set(['node_modules', '.next', '.expo', 'dist', 'coverage', 'build', 'test-results', 'playwright-report', '.git']);
const norm = (s) => s.split(path.sep).join('/');
const rel = (absolute) => norm(path.relative(root, absolute));

if (!fs.existsSync(path.join(root, 'pnpm-workspace.yaml'))) {
  console.error('ERRO: pnpm-workspace.yaml não encontrado. Execute na raiz do monorepo Acolira.');
  process.exit(2);
}

const files = new Map();
function walk(dir) {
  if (!fs.existsSync(dir)) return;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, ent.name);
    if (ent.isDirectory()) { if (!excludedDirs.has(ent.name)) walk(file); continue; }
    if (ent.isFile() && sourceExtensions.has(path.extname(ent.name))) {
      files.set(rel(file), fs.readFileSync(file, 'utf8'));
    }
  }
}
for (const item of relevant) walk(path.join(root, item));

function fileCandidates(target) {
  const ext = path.posix.extname(target);
  const bases = [target];
  if (['.js', '.jsx'].includes(ext)) bases.push(target.slice(0, -ext.length));
  const out = [...bases];
  for (const base of bases) {
    if (!extensions.includes(path.posix.extname(base))) {
      for (const suffix of extensions) out.push(base + suffix);
      for (const platform of ['.native', '.web']) {
        for (const suffix of ['.ts', '.tsx', '.js', '.jsx']) out.push(base + platform + suffix);
      }
      for (const suffix of extensions) out.push(base + '/index' + suffix);
    }
  }
  return [...new Set(out)];
}
function appAliasBase(file) {
  if (file.startsWith('apps/web/')) return 'apps/web/src';
  if (file.startsWith('apps/mobile/')) return 'apps/mobile/src';
  if (file.startsWith('apps/api/')) return 'apps/api/src';
  return null;
}
function resolveTarget(importer, specifier) {
  let target;
  if (specifier.startsWith('./') || specifier.startsWith('../')) {
    target = path.posix.normalize(path.posix.join(path.posix.dirname(importer), specifier));
  } else if (specifier.startsWith('@/')) {
    const base = appAliasBase(importer);
    if (!base) return null;
    target = path.posix.join(base, specifier.slice(2));
  } else return null;
  const candidates = fileCandidates(target);
  return candidates.find((name) => files.has(name))
    || candidates.find((name) => fs.existsSync(path.join(root, name)))
    || null;
}
// Imports ESM convencionais, reexports, import dinâmico e require literal.
// Esta é uma análise de dependências estáticas, não um parser de TypeScript.
const esm = /\b(?:import|export)\s+(?:type\s+)?(?:[^;]*?\s+from\s*)?["']([^"']+)["']/g;
const dynamic = /\b(?:import|require)\s*\(\s*["']([^"']+)["']\s*\)/g;
const exportDeclaration = /^\s*export\s+(?:default\s+)?(?:declare\s+)?(?:async\s+)?(?:function|const|let|class|type|interface|enum)\s+([A-Za-z_$][\w$]*)/gm;
const focus = [
  'apps/web/src/components/common.tsx',
  'apps/web/src/components/ui/button.tsx',
  'apps/web/src/components/tools.tsx',
  'apps/web/src/components/patient.tsx',
  'apps/mobile/src/components/ui.tsx',
  'apps/mobile/src/components/session.tsx',
];
const inbound = new Map();
const outbound = new Map();
const notFound = [];
const edgeSet = new Set();
for (const [file, content] of files) {
  const matches = new Set();
  for (const pattern of [esm, dynamic]) {
    pattern.lastIndex = 0;
    for (const match of content.matchAll(pattern)) matches.add(match[1]);
  }
  const deps = [];
  for (const specifier of matches) {
    const target = resolveTarget(file, specifier);
    if (!target) {
      if ((specifier.startsWith('./') || specifier.startsWith('../') || specifier.startsWith('@/'))
          && !assetExtensions.has(path.posix.extname(specifier))) {
        notFound.push({ file, specifier });
      }
      continue;
    }
    const edge = `${file}\0${target}`;
    if (!files.has(target)) continue; // Arquivo confirmado fora do escopo analisado: não é aresta interna.
    if (edgeSet.has(edge)) continue;
    edgeSet.add(edge);
    deps.push(target);
    const users = inbound.get(target) || new Set();
    users.add(file);
    inbound.set(target, users);
  }
  outbound.set(file, deps);
}

const focusData = focus.map((file) => {
  const content = files.get(file) || '';
  const exported = [...content.matchAll(exportDeclaration)].map((m) => m[1]);
  return { file, exists: files.has(file), lines: content ? content.split(/\r?\n/).length : 0,
    exports: exported, directConsumers: [...(inbound.get(file) || [])].sort(),
    directDependencies: [...(outbound.get(file) || [])].sort() };
});
const globals = files.get('apps/web/src/app/globals.css') || '';
const cssImports = [...globals.matchAll(/@import\s+["']([^"']+)["']/g)].map((m) => m[1]);
const globalCSS = cssImports.map((specifier) => ({
  specifier,
  target: resolveTarget('apps/web/src/app/globals.css', specifier),
}));
const webStyleFiles = [...files.keys()].filter((s) => s.startsWith('apps/web/src/styles/') && s.endsWith('.css'));
const importedGlobal = new Set(globalCSS.map((item) => item.target).filter(Boolean));
const notImportedDirectlyFromGlobal = webStyleFiles.filter((s) => !importedGlobal.has(s)).sort();
const boundaryViolations = [...edgeSet].map((edge) => edge.split('\0')).filter(([source, target]) => {
  if (source.startsWith('apps/web/src/shared/') && target.startsWith('apps/web/src/features/')) return true;
  if (source.startsWith('apps/mobile/src/shared/') && target.startsWith('apps/mobile/src/features/')) return true;
  if (source.startsWith('apps/web/src/shared/ui/') && target === 'apps/web/src/lib/api.ts') return true;
  if (source.startsWith('apps/mobile/src/shared/ui/') && target === 'apps/mobile/src/lib/api.ts') return true;
  return false;
}).map(([source, target]) => ({ source, target }));
const report = {
  generatedAt: new Date().toISOString(),
  basis: 'Fonte local no momento da execução; análise estática, sem execução do código.',
  workspace: { rootName: path.basename(root), sourceFilesScanned: files.size, dependencyEdges: edgeSet.size },
  focus: focusData,
  styles: { globalImports: globalCSS, notImportedDirectlyFromGlobal },
  unresolvedStaticImports: notFound,
  boundaryViolations,
  caveats: [
    'Regex estática pode não cobrir todos os imports dinâmicos; typecheck continua necessário.',
    'CSS sem @import direto em globals.css não implica que esteja inutilizado.',
    'Não há garantia de que o projeto local seja idêntico ao snapshot anterior.',
    'Nenhuma alteração é realizada nos módulos do Acolira.',
  ],
};
const timestamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').replace(/\..+/, '');
const outDir = path.join(root, '.acolira-backups', 'architecture-baseline', 'etapa01-dependencies-' + timestamp);
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'dependencies.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');

const lines = [
  '# Acolira — Etapa 01: mapa de dependências', '',
  `Gerado em ${report.generatedAt}. **Somente leitura do código-fonte.**`, '',
  `Arquivos inspecionados: **${files.size}** · Arestas internas resolvidas: **${edgeSet.size}**.`, '',
  '## Componentes prioritários', '',
  '| Arquivo | Linhas | Exports | Consumidores diretos |',
  '|---|---:|---:|---:|',
  ...focusData.map((x) => `| \`${x.file}\` | ${x.lines} | ${x.exports.length} | ${x.directConsumers.length} |`),
  '', '## Exportações preservadas (contratos de compatibilidade)', '',
  ...focusData.flatMap((x) => [`### \`${x.file}\``, '', x.exports.map((e) => `\`${e}\``).join(', ') || '*Não encontrado.*', '', `Consumidores diretos (${x.directConsumers.length}):`, '', ...(x.directConsumers.map((consumer) => `- \`${consumer}\``)), '']),
  '## Referências de CSS global', '',
  `Imports @import em globals.css: **${globalCSS.length}**.`, '',
  `Arquivos em src/styles/ sem import direto em globals.css: **${notImportedDirectlyFromGlobal.length}**.`, '',
  ...notImportedDirectlyFromGlobal.map((f) => `- \`${f}\` (pode ser importado por outra folha/componente)`),
  '', '## Violações das fronteiras arquiteturais propostas', '',
  `**${boundaryViolations.length}** referências. shared/ não deve importar features/ nem shared/ui importar a API.`, '',
  ...boundaryViolations.map((x) => `- \`${x.source}\` → \`${x.target}\``),
  '', '## Imports estáticos não resolvidos', '',
  `**${notFound.length}** referências potenciais. Confirmar com TypeScript; verificar possíveis falsos positivos.`, '',
  ...notFound.slice(0, 60).map((x) => `- \`${x.file}\` → \`${x.specifier}\``),
  '', '## Próxima ação', '',
  '1. Validar esta saída com o estado local atual.',
  '2. Congelar a lista de exportações de common.tsx e ui.tsx para reexports de compatibilidade.',
  '3. Capturar screenshots do paciente, psicóloga e administração antes da primeira migração visual.',
  '4. Só então iniciar Etapa 02 em alterações pequenas, com typecheck/testes a cada extração.', '',
  'Não mover migrations, alterar RLS, modificar globais CSS nem atualizar dependências nesta etapa.', '',
];
fs.writeFileSync(path.join(outDir, 'MAPA-DEPENDENCIAS.md'), lines.join('\n'), 'utf8');
console.log('Mapa gerado:', outDir);
console.log('Fontes:', files.size, '| Ligações:', edgeSet.size, '| Imports potenciais não resolvidos:', notFound.length);
for (const item of focusData) console.log(`${item.directConsumers.length} consumidores | ${item.exports.length} exports | ${item.file}`);
console.log('CSS sem import direto em globals.css:', notImportedDirectlyFromGlobal.length);
console.log('Violações das fronteiras arquiteturais:', boundaryViolations.length);
