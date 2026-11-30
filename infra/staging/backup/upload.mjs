// Envia o dump cifrado (age) e o manifesto de verificação para o bucket privado de
// backups, com token R2 exclusivo deste job. A retenção é a regra de ciclo de vida do bucket.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';

const [folder] = process.argv.slice(2);
const env = process.env;
const s3 = new S3Client({
  region: 'auto', endpoint: `https://${env.BACKUP_R2_ACCOUNT_ID}.r2.cloudflarestorage.com`, forcePathStyle: true,
  credentials: { accessKeyId: env.BACKUP_R2_ACCESS_KEY_ID, secretAccessKey: env.BACKUP_R2_SECRET_ACCESS_KEY },
});
const prefix = `staging/${new Date().toISOString().replace(/[:.]/g, '-')}`;
for (const [name, type] of [['database.dump.age', 'application/octet-stream'], ['verification.json', 'application/json'], ['roles.json', 'application/json']]) {
  await s3.send(new PutObjectCommand({ Bucket: env.BACKUP_BUCKET, Key: `${prefix}/${name}`, Body: await readFile(join(folder, name)), ContentType: type }));
}
s3.destroy();
console.log(JSON.stringify({ code: 'BACKUP_UPLOADED', prefix }));
