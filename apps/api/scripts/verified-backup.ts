import {createHash} from 'node:crypto';
import {readFile,writeFile,stat} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {join} from 'node:path';
import pg from 'pg';
import {readFileSync} from 'node:fs';

const quote=(value:string)=>'"'+value.replaceAll('"','""')+'"';
export function backupPool(url:string,isolated=false){
 const pool=new pg.Pool({connectionString:url,max:2,connectionTimeoutMillis:5000,
  ssl:!isolated&&process.env.DATABASE_SSL==='true'?{rejectUnauthorized:true,...(process.env.DATABASE_CA_FILE?{ca:readFileSync(process.env.DATABASE_CA_FILE,'utf8')}:{})}:false});
 pool.on('error',()=>{});return pool;
}
export async function assertBackupIdentity(client:pg.PoolClient){
 const row=(await client.query(`SELECT current_user NOT IN ('acolira_app','acolira_migrator')
  AND (rolsuper OR rolbypassrls)
  AND NOT pg_has_role('acolira_app',oid,'MEMBER') AS allowed
  FROM pg_roles WHERE rolname=current_user`)).rows[0];
 if(row?.allowed!==true)throw Error('DEDICATED_BACKUP_ADMIN_REQUIRED');
}
export async function tableManifest(client:pg.PoolClient){
 const tables=(await client.query<{schema:string;name:string}>(`SELECT n.nspname AS schema,c.relname AS name FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE c.relkind='r' AND n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%' AND n.nspname NOT LIKE 'pg_temp%' ORDER BY n.nspname,c.relname`)).rows;
 const result:Record<string,{count:number;sha256:string}>={};
 for(const table of tables){
  const hash=createHash('sha256');let count=0;
  // Only row digests cross the connection; never log patient values. Sorted digests include duplicates.
  await client.query(`DECLARE backup_rows NO SCROLL CURSOR FOR SELECT digest FROM (SELECT encode(sha256(convert_to(row_to_json(t)::text,'UTF8')),'hex') AS digest FROM ONLY ${quote(table.schema)}.${quote(table.name)} t) hashes ORDER BY digest COLLATE "C"`);
  try{while(true){const batch=await client.query<{digest:string}>('FETCH 1000 FROM backup_rows');if(!batch.rows.length)break;for(const row of batch.rows){hash.update(row.digest+'\n');count++;}}}
  finally{await client.query('CLOSE backup_rows');}
  result[table.schema+'.'+table.name]={count,sha256:hash.digest('hex')};
 }
 return result;
}
function pgEnv(connection:string,isolated=false){
 const u=new URL(connection);
 return {...process.env,PGHOST:u.hostname,PGPORT:u.port||'5432',PGDATABASE:decodeURIComponent(u.pathname.slice(1)),PGUSER:decodeURIComponent(u.username),PGPASSWORD:decodeURIComponent(u.password),PGOPTIONS:'-c row_security=off',PGSSLMODE:!isolated&&process.env.DATABASE_SSL==='true'?'verify-full':'disable',PGSSLROOTCERT:process.env.DATABASE_CA_FILE||''};
}
/** Read-only source; destination must be an explicitly provisioned empty isolated database. */
export async function verifiedBackup(sourceUrl:string,restoreUrl:string,folder:string){
 const source=new URL(sourceUrl),destination=new URL(restoreUrl);
 if(!['127.0.0.1','localhost'].includes(destination.hostname)||!/^\/acolira_restore_[a-z0-9_]+$/.test(destination.pathname)||
  (source.port===destination.port && source.pathname===destination.pathname))throw Error('ISOLATED_RESTORE_DATABASE_REQUIRED');
 const src=backupPool(sourceUrl),dst=backupPool(restoreUrl,true);
 const bin=process.env.PG_BIN??'';const executable=(name:string)=>bin?join(bin,name):name;
 let sc:pg.PoolClient|undefined,dc:pg.PoolClient|undefined;
 try{
  sc=await src.connect();dc=await dst.connect();
  await assertBackupIdentity(sc);await assertBackupIdentity(dc);
  const nonempty=(await dc.query(`SELECT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%' AND c.relkind IN ('r','p','v','m','S','f')) AS present`)).rows[0]?.present;
  if(nonempty)throw Error('RESTORE_DATABASE_MUST_BE_EMPTY');
  await sc.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  await sc.query("SET LOCAL row_security=off; SET LOCAL timezone='UTC'; SET LOCAL DateStyle='ISO, YMD'");
  if((await sc.query("SELECT EXISTS(SELECT 1 FROM pg_class WHERE relkind='f') AS present")).rows[0]?.present)throw Error('FOREIGN_TABLE_BACKUP_REQUIRES_REVIEW');
  const snapshot=(await sc.query('SELECT pg_export_snapshot() AS snapshot')).rows[0].snapshot as string;
  const expected=await tableManifest(sc);
  const dump=join(folder,'database.dump');
  const dumped=spawnSync(executable('pg_dump'),['--format=custom','--no-password','--snapshot='+snapshot,'--file',dump],{env:pgEnv(sourceUrl),stdio:'ignore'});
  if(dumped.status!==0||(await stat(dump)).size===0)throw Error('FULL_BACKUP_FAILED');
  await sc.query('ROLLBACK');
  const restored=spawnSync(executable('pg_restore'),['--exit-on-error','--single-transaction','--no-password','--dbname',decodeURIComponent(destination.pathname.slice(1)),dump],{env:pgEnv(restoreUrl,true),stdio:'ignore'});
  if(restored.status!==0)throw Error('ISOLATED_RESTORE_FAILED');
  await dc.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');await dc.query("SET LOCAL row_security=off; SET LOCAL timezone='UTC'; SET LOCAL DateStyle='ISO, YMD'");
  const actual=await tableManifest(dc);
  if(JSON.stringify(actual)!==JSON.stringify(expected))throw Error('RESTORED_TABLE_INTEGRITY_MISMATCH');
  await dc.query('ROLLBACK');
  const sha256=createHash('sha256').update(await readFile(dump)).digest('hex');
  await writeFile(join(folder,'verification.json'),JSON.stringify({format:1,fullBackup:true,rowSecurityBypassed:true,restoreVerified:true,sha256,tables:expected},null,2)+'\n',{mode:0o600});
  return {tableCount:Object.keys(expected).length,restoreVerified:true};
 }finally{
  if(sc){await sc.query('ROLLBACK').catch(()=>{});sc.release();}if(dc){await dc.query('ROLLBACK').catch(()=>{});dc.release();}
  await Promise.all([src.end(),dst.end()]);
 }
}
