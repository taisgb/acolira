import process from 'node:process';
import console from 'node:console';
import { URL } from 'node:url';
import {randomBytes} from 'node:crypto';
import {mkdir,writeFile,unlink} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {join} from 'node:path';
import {backupPool} from '../dist/scripts/verified-backup.js';
const apply=process.argv.includes('--apply');
const emotionReorganization=process.argv.includes('--emotion-reorganization');
if(process.argv.slice(2).some(arg=>!['--apply','--emotion-reorganization'].includes(arg)))throw Error('UNKNOWN_OPTION');
const bin='C:/Program Files/PostgreSQL/17/bin';
const root=join(process.env.LOCALAPPDATA,'Acolira','restore-verification-'+Date.now());
const pg=(name,args,env=process.env)=>spawnSync(join(bin,name),args,{env,stdio:'ignore',windowsHide:true});
let started=false,local,source,migration;
try{
 source=backupPool(process.env.BACKUP_DATABASE_URL);migration=backupPool(process.env.MIGRATION_DATABASE_URL);
 const identity="SELECT inet_server_addr()::text AS address,inet_server_port() AS port,(SELECT oid FROM pg_database WHERE datname=current_database()) AS database_oid,current_database() AS name";
 const a=(await source.query(identity)).rows[0],b=(await migration.query(identity)).rows[0];
 // Localhost IPv4/IPv6 aliases can differ; verify the backup connection through the migration hostname instead.
 const normalized=new URL(process.env.BACKUP_DATABASE_URL);normalized.hostname=new URL(process.env.MIGRATION_DATABASE_URL).hostname;
 const check=backupPool(normalized.toString());try{const same=(await check.query(identity)).rows[0];if(JSON.stringify(same)!==JSON.stringify(b)||a.database_oid!==b.database_oid||a.name!==b.name||a.port!==b.port)throw Error('SOURCE_IDENTITY_MISMATCH');}finally{await check.end();}
 const roles=(await source.query("SELECT rolname FROM pg_roles WHERE rolname NOT LIKE 'pg_%' AND rolname<>'postgres' ORDER BY rolname")).rows;
 await mkdir(root,{recursive:true});
 const who=spawnSync('whoami',[],{encoding:'utf8',windowsHide:true});
 if(who.status!==0||spawnSync('icacls',[root,'/inheritance:r','/grant:r',who.stdout.trim()+':(OI)(CI)F'],{stdio:'ignore',windowsHide:true}).status!==0)throw Error('PRIVATE_DIRECTORY_FAILED');
 const password=randomBytes(32).toString('hex'),pw=join(root,'init-password');await writeFile(pw,password+'\n',{mode:0o600});
 try{if(pg('initdb.exe',['-D',join(root,'data'),'-U','postgres','--auth=scram-sha-256','--pwfile='+pw,'--encoding=UTF8','--locale=C']).status!==0)throw Error('ISOLATED_INIT_FAILED');}finally{await unlink(pw);}
 if(pg('pg_ctl.exe',['-D',join(root,'data'),'-l',join(root,'server.log'),'-o','-h 127.0.0.1 -p 55974','-w','start']).status!==0)throw Error('ISOLATED_START_FAILED');started=true;
 const url=new URL('postgresql://postgres@127.0.0.1:55974/postgres');url.password=password;
 local=backupPool(url.toString(),true);
 for(const r of roles){const q='"'+r.rolname.replaceAll('"','""')+'"';await local.query('CREATE ROLE '+q+' NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE');}
 const name='acolira_restore_verified';await local.query('CREATE DATABASE '+name);url.pathname='/'+name;
 const result=spawnSync(process.execPath,['--env-file=.env','apps/api/dist/scripts/push-activation.js',emotionReorganization?'--emotion-reorganization':'--with-approved-catalog',apply?'--apply':'--backup-only'],{cwd:process.cwd(),env:{...process.env,BACKUP_DATABASE_URL:normalized.toString(),BACKUP_RESTORE_DATABASE_URL:url.toString(),ACOLIRA_BACKUP_DIR:join(process.env.LOCALAPPDATA,'Acolira','backups'),PG_BIN:bin},encoding:'utf8',windowsHide:true});
 // Activation script emits only sanitized status metadata.
 process.stdout.write(result.stdout??'');process.stderr.write(result.stderr??'');
 if(result.status!==0)throw Error('BACKUP_VERIFICATION_FAILED');
 await writeFile(join(root,'result.json'),JSON.stringify({verified:true,migrationsApplied:apply,stopRequestedAfterVerification:true})+'\n');
 console.log(JSON.stringify({isolatedCluster:root,migrationsApplied:apply}));
}catch(e){console.log(/^[A-Z_]+$/.test(e.message)?e.message:'BACKUP_VERIFICATION_FAILED');process.exitCode=1;}
finally{await Promise.all([source?.end(),migration?.end(),local?.end()]);if(started){const stopped=pg('pg_ctl.exe',['-D',join(root,'data'),'-m','fast','-w','stop']);console.log(JSON.stringify({isolatedClusterStopped:stopped.status===0}));}}
