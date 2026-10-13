import {expect,it,vi} from 'vitest';
import type pg from 'pg';
import {withSecurityCheck,DatabaseSecurityTimeoutError} from '../../src/infrastructure/database/security-check.js';
it('discards a connection if cleanup fails and preserves the original failure', async () => {
  const failure=new Error('rejected security contract');
  const query=vi.fn(async (sql:string)=>{if(sql==='ROLLBACK')throw new Error('connection lost');return {rows:[]};});
  const release=vi.fn();
  const pool={connect:async()=>({query,release})} as unknown as pg.Pool;
  await expect(withSecurityCheck(pool,async()=>{throw failure;})).rejects.toBe(failure);
  expect(release).toHaveBeenCalledWith(true);
});
it.each(['57014','25P04'])('reports cancellation %s without database error details',async code=>{
  const release=vi.fn();
  const pool={connect:async()=>({query:vi.fn(async()=>({rows:[]})),release})} as unknown as pg.Pool;
  await expect(withSecurityCheck(pool,async()=>{throw {code,message:'SECRET DATABASE DETAILS'};})).rejects.toEqual(new DatabaseSecurityTimeoutError());
  expect(release).toHaveBeenCalledWith(false);
});
