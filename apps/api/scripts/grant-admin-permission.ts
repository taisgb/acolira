import { loadConfig } from '../src/config/env.js';
import { createPool } from '../src/infrastructure/database/pool.js';
import { grantAdminPermission,grantPermissionSchema } from '../src/modules/admin/permissions.js';
async function main(){
 if(!process.env.MIGRATION_DATABASE_URL)throw new Error('Migration URL required');
 const chunks:Buffer[]=[];let size=0;
 for await(const chunk of process.stdin){const bytes=Buffer.from(chunk as Uint8Array);size+=bytes.length;if(size>8192)throw new Error('Input too large');chunks.push(bytes);}
 const input=grantPermissionSchema.parse(JSON.parse(Buffer.concat(chunks).toString('utf8')));
 const pool=createPool(loadConfig({...process.env,DATABASE_URL:process.env.MIGRATION_DATABASE_URL}));
 try {const result=await grantAdminPermission(pool,input);process.stdout.write(JSON.stringify(result)+'\n');}
 finally{await pool.end();for(const b of chunks)b.fill(0);}
}
void main().catch(()=>{process.stderr.write('Administrator permission change failed\n');process.exitCode=1;});
