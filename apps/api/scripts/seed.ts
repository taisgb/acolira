import { loadConfig } from '../src/config/env.js';
import { createPool } from '../src/infrastructure/database/pool.js';
async function main() {
 if(!process.env.MIGRATION_DATABASE_URL)throw new Error('Migration URL required');
 const pool=createPool(loadConfig({...process.env,DATABASE_URL:process.env.MIGRATION_DATABASE_URL}));
 try {
  const client=await pool.connect();
  try {
   if((await client.query('SELECT current_user AS role')).rows[0].role!=='acolira_migrator')throw new Error('Migration role required');
   await client.query('BEGIN');
   await client.query('SELECT billing_private.seed_catalog()');
   await client.query('SELECT care_private.seed_emotions()');
   await client.query('SELECT care_private.seed_tools()');
   await client.query('COMMIT');
  } catch(error) {await client.query('ROLLBACK');throw error;} finally {client.release();}
 } finally {await pool.end();}
}
void main().catch(()=>{process.stderr.write('Catalog seed failed\n');process.exitCode=1;});

