import pg from 'pg';
import process from 'node:process';
import console from 'node:console';
import { URL } from 'node:url';
import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { decodeMigrationSql, matchesMigrationChecksum, migrationChecksum } from '../dist/src/infrastructure/database/migration-checksum.js';

// Diagnóstico seguro: leitura do histórico por padrão; nunca aplica migrações.
// --teste-sql: testa SOMENTE a migration pendente 0035 em transação ROLLBACK,
//              e SOMENTE contra localhost com histórico 0001..0034 íntegro.
const migrationUrl = process.env.MIGRATION_DATABASE_URL;
if (!migrationUrl) {
  console.error('ERRO: MIGRATION_DATABASE_URL não foi carregada do .env.');
  process.exitCode = 1;
} else {
  let connection;
  try { connection = new URL(migrationUrl); }
  catch { console.error('ERRO: MIGRATION_DATABASE_URL não é uma URL válida.'); process.exitCode = 1; }
  if (connection) {
    const localHost = ['localhost', '127.0.0.1', '[::1]', '::1'].includes(connection.hostname.toLowerCase());
    console.log(`Destino (sem senha): ${connection.hostname}:${connection.port || '5432'}${connection.pathname}`);
    console.log(`Tipo de execução: ${process.argv.includes('--teste-sql') ? 'simulação SQL com ROLLBACK' : 'somente leitura'}`);
    const pool = new pg.Pool({ connectionString: migrationUrl, connectionTimeoutMillis: 5000, max: 1,
      ...(!process.argv.includes('--teste-sql') ? { options: '-c default_transaction_read_only=on' } : {}) });
    let client;
    try {
      client = await pool.connect();
      const env = await client.query(`SELECT current_user AS usuario, current_database() AS banco,
        to_regclass('migrations.applied')::text AS tabela_historico,
        to_regclass('app.emotional_records')::text AS tabela_registros`);
      const { usuario, banco, tabela_historico, tabela_registros } = env.rows[0];
      console.log(`Conexão: usuário=${usuario}; banco=${banco}; histórico=${tabela_historico ?? 'ausente'}; registros=${tabela_registros ?? 'ausente'}`);
      if (usuario !== 'acolira_migrator') console.log('PROBLEMA: executor exige o usuário acolira_migrator.');
      if (!tabela_historico) {
        console.log('PROBLEMA: tabela migrations.applied ausente; o banco pode não estar provisionado.');
      } else {
        const applied = (await client.query('SELECT name, checksum FROM migrations.applied ORDER BY name')).rows;
        const directory = resolve('migrations');
        const names = (await readdir(directory)).filter(name => /^\d{4}_[a-z0-9_]+\.up\.sql$/.test(name)).sort();
        const files = await Promise.all(names.map(async name => {
          const sql = decodeMigrationSql(await readFile(resolve(directory, name)));
          return { name, sql, checksum: migrationChecksum(sql) };
        }));
        console.log(`Histórico: ${applied.length} aplicadas; ${files.length} arquivos locais.`);
        console.log(`Última aplicada: ${applied.at(-1)?.name ?? '(nenhuma)'}`);
        const problem = applied.findIndex((row, i) => files[i]?.name !== row.name || !matchesMigrationChecksum(row.name, files[i].sql, row.checksum));
        if (problem !== -1) {
          console.log(`DIVERGÊNCIA no item ${problem + 1}: banco=${applied[problem].name}; arquivo=${files[problem]?.name ?? '(ausente)'}`);
          console.log(`Tipo: ${files[problem]?.name === applied[problem].name ? 'checksum diferente' : 'nome/ordem diferente'}`);
          console.log('Não modifique migrations.applied nem arquivos históricos. Envie esta saída para análise.');
        } else {
          const pending = files.slice(applied.length);
          console.log(`Próximas pendentes: ${pending.length ? pending.map(f => f.name).join(', ') : '(nenhuma)'}`);
          if (process.argv.includes('--teste-sql')) {
            const next = pending[0];
            if (!localHost) {
              console.log('SIMULAÇÃO RECUSADA: permitida somente em localhost.');
            } else if (usuario !== 'acolira_migrator' || next?.name !== '0035_required_record_context.up.sql' || pending.length !== 1) {
              console.log('SIMULAÇÃO RECUSADA: exige 0035 como única pendente e usuário migrator.');
            } else {
              try {
                await client.query('BEGIN');
                await client.query("SET LOCAL lock_timeout = '2s'");
                await client.query("SET LOCAL statement_timeout = '10s'");
                await client.query(next.sql);
                console.log('SQL 0035 executou sem erro na simulação. Nenhuma alteração foi persistida.');
              } catch (error) {
                console.log(`ERRO DO POSTGRESQL na 0035: código=${error.code ?? 'indisponível'}, mensagem=${error.message}`);
                if (error.detail) console.log(`Detalhe: ${error.detail}`);
                if (error.hint) console.log(`Sugestão: ${error.hint}`);
              } finally {
                await client.query('ROLLBACK');
                console.log('ROLLBACK confirmado: simulação revertida.');
              }
            }
          }
        }
      }
    } catch (error) {
      console.error(`ERRO DA CONEXÃO/LEITURA: código=${error.code ?? 'indisponível'}; mensagem=${error.message}`);
      process.exitCode = 1;
    } finally {
      if (client) client.release();
      await pool.end();
    }
  }
}
