/** Verifica paridade dos IDs e cores entre os adaptadores web e mobile sem acessar dados clínicos. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const web = resolve(here, '../src/features/goals/model/goal-visuals.tsx');
const mobile = resolve(here, '../../mobile/src/features/goals/model/goal-visuals.tsx');
const api = resolve(here, '../../api/src/modules/goals/contracts.ts');

function entries(file) {
  const source = readFileSync(file, 'utf8');
  const values = [...source.matchAll(/\{\s*id:\s*"([A-Z_]+)"[^\n]*?color:\s*"(#[0-9A-Fa-f]{6})",\s*background:\s*"(#[0-9A-Fa-f]{6})"\s*\}/g)].map(([, id, color, background]) => ({ id, color: color.toUpperCase(), background: background.toUpperCase() }));
  if (values.length !== 7 || new Set(values.map(v => v.id)).size !== values.length) {
    throw Error(`Esperados 7 ícones únicos em ${file}; encontrados ${values.length}`);
  }
  return values;
}
const w = entries(web);
const m = entries(mobile);
if (JSON.stringify(w) !== JSON.stringify(m)) throw Error('Catálogos web e mobile divergem em identificadores/cores');
const contract = readFileSync(api, 'utf8');
for (const item of w) {
  if (!contract.includes(`'${item.id}'`)) throw Error(`ID não permitido no contrato da API: ${item.id}`);
}
console.log(`OK: ${w.length} ícones, cores e identificadores sincronizados entre web, mobile e API.`);
