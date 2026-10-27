import {it,expect,vi} from 'vitest';
import {createHash} from 'node:crypto';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type pg from 'pg';
import {migrate} from '../../src/infrastructure/database/migrate.js';
it('blocks unrelated pending migrations inside the runner before executing SQL',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'acolira-migration-guard-'));
 try{
  const appliedSql='SELECT 1;',unexpected='SELECT 2;',target='SELECT 3;';
  await writeFile(join(dir,'0042_existing.up.sql'),appliedSql);
  await writeFile(join(dir,'0043_unrelated.up.sql'),unexpected);
  await writeFile(join(dir,'0044_generic_push_notifications.up.sql'),target);
  const query=vi.fn(async(sql:string)=>{
   if(sql.includes('current_user ='))return {rows:[{allowed:true}]};
   if(sql.startsWith('SELECT name, checksum'))return {rows:[{name:'0042_existing.up.sql',checksum:createHash('sha256').update(appliedSql).digest('hex')}]};
   return {rows:[]};
  });
  const release=vi.fn();
  const pool={connect:async()=>({query,release})} as unknown as pg.Pool;
  await expect(migrate(pool,dir,'up',['0044_generic_push_notifications.up.sql'])).rejects.toThrow('Unexpected pending migrations');
  expect(query).not.toHaveBeenCalledWith(unexpected);expect(query).not.toHaveBeenCalledWith(target);
  expect(query).toHaveBeenCalledWith('ROLLBACK');expect(release).toHaveBeenCalledOnce();
 }finally{await rm(dir,{recursive:true,force:true});}
});
it.each([false,true])('applies the exact controlled batch in order (approved catalog: %s)',async(includeCatalog)=>{
 const dir=await mkdtemp(join(tmpdir(),'acolira-migration-order-'));
 try{
  const names=[...(includeCatalog?['0043_emotion_catalog_expansion.up.sql']:[]),'0044_generic_push_notifications.up.sql','0045_professional_notifications.up.sql'];
  for(const name of names)await writeFile(join(dir,name),`SELECT '${name}';`);
  const query=vi.fn(async(sql:string)=>{
   if(sql.includes('current_user ='))return {rows:[{allowed:true}]};
   return {rows:[]};
  });
  const pool={connect:async()=>({query,release:vi.fn()})} as unknown as pg.Pool;
  await migrate(pool,dir,'up',names);
  const sql=query.mock.calls.map(call=>call[0]);
  for(let i=1;i<names.length;i++)expect(sql.indexOf(`SELECT '${names[i-1]}';`)).toBeLessThan(sql.indexOf(`SELECT '${names[i]}';`));
  expect(query).toHaveBeenCalledWith('COMMIT');
 }finally{await rm(dir,{recursive:true,force:true});}
});
