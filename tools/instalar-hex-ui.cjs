#!/usr/bin/env node
/*
 * Scoped installer for the current Acolira Web source.
 * It finds JSX section boundaries with TypeScript's parser and REFUSES edits
 * when the expected "Cor personalizada (HEX)" and "Imagem" are not siblings
 * inside the same Appearance Card. Never touches DB / APIs / migrations.
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const args = process.argv.slice(2);
const rootArgIndex = args.indexOf('--project');
const root = path.resolve(rootArgIndex >= 0 ? args[rootArgIndex + 1] : process.cwd());
const apply = args.includes('--apply');
const check = !apply;
const manifestRoot = path.resolve(__dirname, '..');
const screenRel = 'apps/web/src/features/professional-space/screens/ProfessionalSpaceSettings.tsx';
const componentRel = 'apps/web/src/features/professional-space/components/CustomAccentColorField.tsx';
const cssRel = 'apps/web/src/features/professional-space/components/CustomAccentColorField.module.css';
const screen = path.join(root, screenRel);
const component = path.join(root, componentRel);
const css = path.join(root, cssRel);
const name = 'CustomAccentColorField';

function fail(msg) { console.error('ABORTADO: ' + msg); process.exit(1); }
function sha(s) { return crypto.createHash('sha256').update(s).digest('hex'); }
function file(f) { return fs.readFileSync(f, 'utf8'); }
function ensureNoCollision(dest, expected) {
  if (fs.existsSync(dest) && file(dest) !== expected) {
    fail('Já existe arquivo diferente: ' + path.relative(root, dest) + '. Não sobrescrevi.');
  }
}

if (!fs.existsSync(screen)) fail('Não encontrei ' + screenRel + '. Confira o diretório do projeto.');
const tsPaths = [path.join(root, 'apps/web'), path.join(root, 'apps/api'), root, __dirname];
let ts;
try { ts = require(require.resolve('typescript', { paths: tsPaths })); }
catch { fail('TypeScript não está instalado no workspace. Rode pnpm install no projeto antes de tentar novamente.'); }

const old = file(screen);
const staged = [
  [component, file(path.join(manifestRoot, componentRel))],
  [css, file(path.join(manifestRoot, cssRel))],
];
for (const [dest, contents] of staged) ensureNoCollision(dest, contents);

const currentImport = old.includes('CustomAccentColorField');
if (currentImport) {
  if (!old.includes('<CustomAccentColorField')) fail('O arquivo já menciona CustomAccentColorField, mas o uso não foi encontrado. Verifique manualmente.');
  if (check) {
    console.log('A tela já utiliza CustomAccentColorField. Nenhuma alteração necessária.');
    process.exit(0);
  }
  for (const [dest, contents] of staged) {
    fs.mkdirSync(path.dirname(dest), {recursive:true});
    if (!fs.existsSync(dest)) fs.writeFileSync(dest, contents);
  }
  console.log('Componente já instalado. Arquivos auxiliares conferidos.');
  process.exit(0);
}

for (const symbol of ['accentHex', 'setAccentHex', 'accentTheme', 'resource.data', 'busy', 'accentForTheme', 'customColorEnabled']) {
  if (!old.includes(symbol)) fail(`Não encontrei símbolo esperado (${symbol}) em ${screenRel}. O formato mudou; não apliquei patch.`);
}

const sf = ts.createSourceFile(screen, old, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
if (sf.parseDiagnostics.length) fail('A tela atual possui erros de parse; não editei o arquivo.');
const hexAt = old.indexOf('Cor personalizada (HEX)');
if (hexAt < 0) fail('Não encontrei o campo "Cor personalizada (HEX)".');
if (old.indexOf('Cor personalizada (HEX)', hexAt + 1) >= 0) fail('Encontrei mais de um campo HEX; revisão manual necessária.');
const imgAt = old.indexOf('>Imagem<', hexAt);
if (imgAt < 0) fail('Não encontrei o cabeçalho Imagem após o campo HEX.');

function deepestAt(start, node = sf) {
  for (const ch of node.getChildren(sf)) {
    if (ch.pos <= start && start < ch.end) return deepestAt(start, ch);
  }
  return node;
}
function jsxElement(node) {
  for (let p = node; p; p = p.parent) {
    if (ts.isJsxElement(p)) return p;
  }
  return null;
}
function cardAncestor(node) {
  for (let p = node; p; p = p.parent) {
    if (ts.isJsxElement(p) && p.openingElement.tagName.getText(sf) === 'Card') return p;
  }
  return null;
}
const hexNode = deepestAt(hexAt);
const imgNode = deepestAt(imgAt + 1);
const card = cardAncestor(hexNode);
if (!card || card !== cardAncestor(imgNode)) fail('HEX e Imagem não pertencem ao mesmo <Card>. O layout mudou.');
const directChild = (pos) => card.children.find(ch => ch.getStart(sf) <= pos && pos < ch.end);
const hexChild = directChild(hexAt);
const imgChild = directChild(imgAt + 1);
if (!hexChild || !imgChild || hexChild === imgChild) fail('Não encontrei limites seguros entre os campos HEX e Imagem.');
const start = hexChild.getStart(sf);
const end = imgChild.getStart(sf);
if (start >= end) fail('A ordem dos campos está diferente da esperada.');
const replaced = old.slice(start, end);
if (!replaced.includes('Cor personalizada (HEX)') || replaced.includes('Cor de destaque') || replaced.includes('logoAvailable')) fail('O bloco encontrado contém conteúdo fora do HEX; substituição cancelada.');
if (replaced.length > 7500) fail('O trecho HEX é grande demais para substituição automática.');

// Preserve the existing state, setter, palette logic, eligibility and save behavior.
const jsx = `<CustomAccentColorField\n                  value={accentHex}\n                  onChange={(value) => setAccentHex(value)}\n                  disabled={!resource.data.enabled || !resource.data.customColorEnabled || busy}\n                  unavailable={!resource.data.customColorEnabled}\n                  fallbackColor={accentForTheme(accentTheme)}\n                  appliedColor={accentForTheme(accentTheme, accentHex ?? undefined)}\n                />\n                `;
let updated = old.slice(0, start) + jsx + old.slice(end);
const firstImport = updated.search(/^import\s/m);
if (firstImport < 0) fail('Não encontrei imports válidos para integrar o componente.');
updated = updated.slice(0, firstImport) + 'import { CustomAccentColorField } from "@/features/professional-space/components/CustomAccentColorField";\n' + updated.slice(firstImport);
const parsed = ts.createSourceFile(screen, updated, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
if (parsed.parseDiagnostics.length) fail('O TSX gerado não passou no parse; nenhum arquivo foi modificado.');
if (updated.indexOf('>Imagem<') < 0 || updated.indexOf('Cor de destaque') < 0) fail('Não foi possível preservar paletas/Imagem; nenhum arquivo modificado.');

console.log('Arquivo-alvo: ' + screenRel);
console.log('Trecho original: ' + replaced.length + ' caracteres; apenas o campo HEX será substituído.');
console.log('Integridade TSX: OK.');
if (check) {
  console.log('CHECK OK. Para instalar, repita com --apply. Nenhum arquivo foi alterado.');
  process.exit(0);
}
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const backupDir = path.join(root, '.acolira-backups', 'hex-ui-refinado', stamp);
fs.mkdirSync(path.join(backupDir, path.dirname(screenRel)), {recursive:true});
fs.copyFileSync(screen, path.join(backupDir, screenRel));
try {
  for (const [dest, contents] of staged) {
    fs.mkdirSync(path.dirname(dest), {recursive:true});
    if (!fs.existsSync(dest)) fs.writeFileSync(dest, contents);
  }
  fs.writeFileSync(screen, updated);
} catch (error) {
  fs.copyFileSync(path.join(backupDir, screenRel), screen);
  console.error('Erro ao gravar; tela restaurada do backup.');
  throw error;
}
console.log('INSTALADO. Backup da tela: ' + path.join(backupDir, screenRel));
console.log('Valide: pnpm --filter @acolira/web typecheck');
