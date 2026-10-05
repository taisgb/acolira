import { KMSClient } from '@aws-sdk/client-kms';
import { loadConfig } from '../src/config/env.js';
import { loadCareConfig } from '../src/modules/care/config.js';
import { createPool } from '../src/infrastructure/database/pool.js';
import { CryptoService } from '../src/infrastructure/crypto/service.js';
import { LocalKeyProvider,AwsKmsKeyProvider } from '../src/infrastructure/crypto/providers.js';
import { provisionAdmin,provisionSchema } from '../src/modules/admin/provision.js';
async function main(){
 if(!process.env.MIGRATION_DATABASE_URL)throw new Error('Migration URL required');
 const chunks:Buffer[]=[];let size=0;
 for await(const chunk of process.stdin){const bytes=Buffer.from(chunk as Uint8Array);size+=bytes.length;if(size>8192)throw new Error('Input too large');chunks.push(bytes);}
 const input=provisionSchema.parse(JSON.parse(Buffer.concat(chunks).toString('utf8')));
 const config=loadCareConfig();
 const kms=config.CRYPTO_PROVIDER==='aws-kms'?new KMSClient({region:config.AWS_REGION,maxAttempts:2,requestHandler:{connectionTimeout:2000,requestTimeout:5000}}):null;
 const provider=kms?new AwsKmsKeyProvider(kms,config.CRYPTO_KEY_ID,new Set(config.allowedKeys)):new LocalKeyProvider(new Map(Object.entries(config.localKeys).map(([id,key])=>[id,Buffer.from(key,'base64')])),config.CRYPTO_KEY_ID);
 const pool=createPool(loadConfig({...process.env,DATABASE_URL:process.env.MIGRATION_DATABASE_URL}));
 try {const result=await provisionAdmin(pool,new CryptoService(provider),input);process.stdout.write(JSON.stringify(result)+'\n');}
 finally{await pool.end();kms?.destroy();for(const b of chunks)b.fill(0);}
}
void main().catch(()=>{process.stderr.write('Administrator provisioning failed\n');process.exitCode=1;});
