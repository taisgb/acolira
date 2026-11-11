// Diagnostico SOMENTE LEITURA para migracoes e seguranca da v0056.
// Executar a partir de apps/api, com .env carregado, usando MIGRATION_DATABASE_URL.
// Nao imprime credenciais, nao altera o banco.
import pg from 'pg';
import { readdir, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const url = process.env.MIGRATION_DATABASE_URL;
if (!url) {
  console.error('MIGRATION_DATABASE_URL nao esta configurada. Nenhuma alteracao realizada.');
  process.exit(1);
}
const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 8000 });
let connected = false;
let begun = false;
try {
  await client.connect();
  connected = true;
  await client.query('BEGIN READ ONLY');
  begun = true;
  const migrationFiles = (await readdir(join(process.cwd(), 'migrations')))
    .filter((n) => /^\d{4}_[a-z0-9_]+\.up\.sql$/.test(n))
    .sort();
  const applied = (await client.query('SELECT name, checksum FROM migrations.applied ORDER BY name')).rows;
  let consistent = true;
  for (let i = 0; i < applied.length; i++) {
    const name = applied[i].name;
    const matchingPosition = migrationFiles[i] === name;
    const content = matchingPosition ? await readFile(join(process.cwd(), 'migrations', name), 'utf8') : '';
    const checksumMatches = matchingPosition && createHash('sha256').update(content).digest('hex') === applied[i].checksum;
    if (!checksumMatches) {
      consistent = false;
      console.log(`DIVERGENCIA NO HISTORICO: ${name} (posicao/checksum)`);
    }
  }
  const pending = migrationFiles.slice(applied.length);
  const state = (await client.query(`
    SELECT
      to_regclass('auth_private.professional_emotion_notifications') IS NOT NULL AS tabela,
      to_regprocedure('auth_api.professional_unread_updates_count()') IS NOT NULL AS contagem,
      to_regprocedure('auth_api.list_professional_emotion_updates(timestamptz,uuid)') IS NOT NULL AS listagem,
      to_regprocedure('auth_api.read_professional_emotion_update(uuid)') IS NOT NULL AS marcar_lida,
      EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='auth_private' AND tablename='professional_emotion_notifications' AND policyname='migration_owner') AS politica_rls,
      EXISTS(SELECT 1 FROM pg_trigger WHERE tgname='capture_professional_emotion_notification' AND tgrelid=to_regclass('app.emotional_records') AND tgenabled='O') AS gatilho
  `)).rows[0];
  console.log('\n=== ACOLIRA: DIAGNOSTICO 0056 (SOMENTE LEITURA) ===');
  console.log('Historico de migrations consistente:', consistent ? 'SIM' : 'NAO');
  console.log('Ultima migration registrada:', applied.at(-1)?.name ?? 'nenhuma');
  console.log('Migration 0056 registrada:', applied.some(r=>r.name==='0056_professional_emotion_unread.up.sql') ? 'SIM' : 'NAO');
  console.log('Arquivos pendentes:', pending.length ? pending.join(', ') : 'nenhum');
  for (const [k, v] of Object.entries(state)) console.log(`${k}: ${v ? 'SIM' : 'NAO'}`);
  console.log('Nenhuma alteracao realizada no banco.');
  await client.query('ROLLBACK');
  begun = false;
} catch (error) {
  console.error('Diagnostico interrompido:', error?.message ?? 'erro desconhecido');
  process.exitCode = 1;
} finally {
  if (connected) {
    if (begun) { try { await client.query('ROLLBACK'); } catch {} }
    await client.end();
  }
}
