// Prepara o destino efêmero (papéis referenciados pelo dump + banco vazio) e executa
// o backup verificado existente (apps/api/scripts/verified-backup.ts).
import pg from 'pg';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { verifiedBackup, backupPool } from '../dist/scripts/verified-backup.js';

const [folder] = process.argv.slice(2);
const source = process.env.BACKUP_SOURCE_URL, restore = new URL(process.env.RESTORE_URL);
const ident = s => '"' + s.replaceAll('"', '""') + '"';

const src = backupPool(source);
const roles = (await src.query("SELECT rolname FROM pg_roles WHERE rolname !~ '^pg_' AND rolname<>current_user")).rows.map(r => r.rolname);
const owner = (await src.query('SELECT current_user AS name')).rows[0].name;
await src.end();

const admin = new pg.Client({ connectionString: Object.assign(new URL(restore), { pathname: '/postgres' }).toString() });
await admin.connect();
for (const role of new Set([...roles, owner])) {
  if (role === 'restore_admin') continue;
  await admin.query(`CREATE ROLE ${ident(role)} NOLOGIN`);
}
await admin.query(`CREATE DATABASE ${ident(restore.pathname.slice(1))}`);
await admin.end();

const result = await verifiedBackup(source, restore.toString(), folder);
// Nomes dos papéis referenciados pelo dump (sem senhas), usados pelo ensaio de restauração.
writeFileSync(join(folder, 'roles.json'), JSON.stringify([...new Set([...roles, owner])].sort()) + '\n', { mode: 0o600 });
console.log(JSON.stringify({ code: 'RESTORE_VERIFIED', tables: result.tableCount }));
