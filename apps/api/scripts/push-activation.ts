import {mkdir,readFile,readdir,chmod} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadConfig} from '../src/config/env.js';
import {createPool} from '../src/infrastructure/database/pool.js';
import {assertDatabaseSecurity} from '../src/infrastructure/database/security.js';
import {verifiedBackup} from './verified-backup.js';
import {migrate} from '../src/infrastructure/database/migrate.js';
import {decodeMigrationSql,matchesMigrationChecksum} from '../src/infrastructure/database/migration-checksum.js';
const emotionOnly=process.argv.includes('--emotion-reorganization');
const target=process.argv.includes('--professional')?'0045_professional_notifications.up.sql':'0044_generic_push_notifications.up.sql';
const expected=emotionOnly?['0046_emotion_affection_reorganization.up.sql']:process.argv.includes('--with-approved-catalog')?['0043_emotion_catalog_expansion.up.sql','0044_generic_push_notifications.up.sql','0045_professional_notifications.up.sql']:process.argv.includes('--all-notifications')?['0044_generic_push_notifications.up.sql','0045_professional_notifications.up.sql']:[target];
const directory=fileURLToPath(new URL('../../migrations',import.meta.url));
// Diagnostic metadata is intentionally limited to fixed stage names and safe error codes.
let safeDiagnosticStage = 'startup';
async function main(){
 const apply=process.argv.includes('--apply'),backupOnly=process.argv.includes('--backup-only');
 if(apply&&backupOnly)throw Error('CHOOSE_BACKUP_OR_APPLY');
 safeDiagnosticStage = 'validate_migration_configuration';
 if(!process.env.MIGRATION_DATABASE_URL)throw Error('MIGRATION_CONNECTION_REQUIRED');
 const config=loadConfig({...process.env,DATABASE_URL:process.env.MIGRATION_DATABASE_URL});
 const pool=createPool(config);
 safeDiagnosticStage = 'read_migration_files';
 try{
  const names=(await readdir(directory)).filter(n=>/^\d{4}_[a-z0-9_]+\.up\.sql$/.test(n)).sort();
  const sqlFiles=await Promise.all(names.map(async n=>decodeMigrationSql(await readFile(join(directory,n)))));
  safeDiagnosticStage = 'connect_migration_database';
  const c=await pool.connect();
  let pending:string[]=[];
  try{
   safeDiagnosticStage = 'begin_migration_readonly';
   await c.query('BEGIN READ ONLY');
   safeDiagnosticStage = 'validate_migration_role';
   const role=(await c.query("SELECT current_user='acolira_migrator' AS ok")).rows[0]?.ok;
   if(!role)throw Error('MIGRATION_ROLE_REQUIRED');
   safeDiagnosticStage = 'read_applied_migrations';
   const applied=(await c.query<{name:string;checksum:string}>('SELECT name,checksum FROM migrations.applied ORDER BY name')).rows;
   if(!applied.every((row,i)=>{
    const sql=sqlFiles[i];
    return row.name===names[i]&&sql!==undefined&&matchesMigrationChecksum(row.name,sql,row.checksum);
   }))throw Error('MIGRATION_HISTORY_MISMATCH');
   pending=names.slice(applied.length);
   await c.query('ROLLBACK');
  }finally{await c.query('ROLLBACK').catch(()=>undefined);c.release();}
  // An independently developed audio migration may exist in the directory.
  // The emotion release permits ONLY the reviewed 0047 as a later pending file;
  // it must never execute 0047 or another migration implicitly.
  const isExactBatch=JSON.stringify(pending)===JSON.stringify(expected);
  const isEmotionWithPendingAudio=emotionOnly
   && pending.length===2
   && pending[0]===expected[0]
   && pending[1]==='0047_audio_aac_m4a.up.sql';
  const expectedBatchMatches=isExactBatch||isEmotionWithPendingAudio;
  safeDiagnosticStage = 'emit_preflight_status';
  console.log(JSON.stringify({historyMatches:true,pending,pushSecretConfigured:Boolean(process.env.EXPO_ACCESS_TOKEN),mode:apply?'apply':backupOnly?'backup-only':'read-only'}));
  const workersDisabled=process.env.ACOLIRA_PUSH_ENABLED!=='true'&&process.env.ACOLIRA_PROFESSIONAL_PUSH_ENABLED!=='true';
  console.log(JSON.stringify({workersDisabled,backupAdminConfigured:Boolean(process.env.BACKUP_DATABASE_URL),isolatedRestoreConfigured:Boolean(process.env.BACKUP_RESTORE_DATABASE_URL),expectedBatchMatches}));
  safeDiagnosticStage = 'validate_workers_and_migration_batch';
  if(!workersDisabled)throw Error('DISABLE_PUSH_WORKERS_BEFORE_MIGRATING');
  if(!apply&&!backupOnly)return;
  if(!expectedBatchMatches)throw Error('OTHER_MIGRATIONS_PENDING_OR_ALREADY_APPLIED');
  // Expo credentials belong to delivery configuration, never to database migrations.
  const source=process.env.BACKUP_DATABASE_URL,restore=process.env.BACKUP_RESTORE_DATABASE_URL;
  if(!source||!restore)throw Error('BACKUP_AND_ISOLATED_RESTORE_CONNECTIONS_REQUIRED');
  const migrationUrl=new URL(config.DATABASE_URL),backupUrl=new URL(source);
  if(migrationUrl.hostname!==backupUrl.hostname||(migrationUrl.port||'5432')!==(backupUrl.port||'5432')||migrationUrl.pathname!==backupUrl.pathname)throw Error('BACKUP_SOURCE_MUST_MATCH_MIGRATION_DATABASE');
  // Verify the reviewed RLS/ACL contract before exporting with the separate backup identity.
  safeDiagnosticStage = 'validate_database_security';
  const runtime=createPool(loadConfig());
  try{await assertDatabaseSecurity(runtime);}finally{await runtime.end();}
  safeDiagnosticStage = 'prepare_private_backup_directory';
  const backupRoot=process.env.ACOLIRA_BACKUP_DIR;
  if(!backupRoot)throw Error('PRIVATE_BACKUP_DIRECTORY_REQUIRED');
  const folder=join(backupRoot,'push-'+new Date().toISOString().replace(/[:.]/g,'-'));
  await mkdir(folder,{recursive:true,mode:0o700});
  if(process.platform==='win32'){
   const identity=spawnSync('whoami',[],{encoding:'utf8'});
   if(identity.status!==0)throw Error('BACKUP_ACL_FAILED');
   const acl=spawnSync('icacls',[folder,'/inheritance:r','/grant:r',identity.stdout.trim()+':(OI)(CI)F'],{stdio:'ignore'});
   if(acl.status!==0)throw Error('BACKUP_ACL_FAILED');
  }else await chmod(folder,0o700);
  safeDiagnosticStage = 'verify_backup_restore';
  const verification=await verifiedBackup(source,restore,folder);
  if(backupOnly){console.log(JSON.stringify({backup:folder,...verification,migrationsApplied:[]}));return;}
  // Guard is checked again inside the runner's advisory lock/transaction.
  safeDiagnosticStage = 'apply_explicit_migration_batch';
  await migrate(pool,directory,'up',expected,emotionOnly?{allowedLaterPending:['0047_audio_aac_m4a.up.sql']}:{});
  console.log(JSON.stringify({migrationsApplied:expected,backup:folder,deviceDeliveryVerified:false}));
 }finally{await pool.end();}
}
void main().catch(error=>{
 const allowed=/^[A-Z_]+$/.test(String(error?.message));
 console.error(allowed?error.message:'PUSH_PREPARATION_FAILED');
 // Opt-in: never print error.message, SQL, connection strings, users, stack or clinical data.
 if(process.env.ACOLIRA_SAFE_DIAGNOSTICS==='1'){
  const code=typeof error?.code==='string'?error.code:'';
  const safeCodes=new Set(['28P01','28000','3D000','42501','42P01','53300','57P03','08006','08001','ECONNREFUSED','ETIMEDOUT','ENOTFOUND']);
  console.error(JSON.stringify({diagnostic:'acolira_0046',stage:safeDiagnosticStage,code:safeCodes.has(code)?code:'OTHER'}));
 }
 process.exitCode=1;
});
