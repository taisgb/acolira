import { HeadBucketCommand, PutObjectCommand, DeleteObjectCommand, type S3Client } from '@aws-sdk/client-s3';
import { AppError } from '../../shared/errors.js';
import { S3PrivateStorage } from './service.js';
import {isEncryptedAudio} from './encrypted-audio.js';

/** R2 compatibility adapter. Never treat HeadBucket as proof that public access is disabled. */
export class R2PrivateStorage extends S3PrivateStorage {
 constructor(client:S3Client,bucket:string,private readonly cleanupAcknowledged:boolean){super(client,bucket);}
 override async assertPrivate() {
  // Bucket existence/access only. Public-domain and r2.dev access require console audit.
  await this.client.send(new HeadBucketCommand({Bucket:this.bucket}));
 }
 override async assertUnversioned(){
  // R2 doesn't implement GetBucketVersioning via S3 API. Require separate operator approval.
  if(!this.cleanupAcknowledged)throw new Error('R2 cleanup is not approved');
 }
 override async put(key:string,bytes:Buffer){
  this.assertKey(key);
  // R2 encrypts at rest automatically; AWS S3 ServerSideEncryption header is not used.
  await this.client.send(new PutObjectCommand({Bucket:this.bucket,Key:key,Body:bytes,ContentType:isEncryptedAudio(bytes)?'application/octet-stream':key.endsWith('.m4a')?'audio/mp4':'audio/wav',CacheControl:'private, no-store'}));
 }
 override async remove(key:string){
  this.assertKey(key);
  await this.assertUnversioned();
  await this.client.send(new DeleteObjectCommand({Bucket:this.bucket,Key:key}));
 }
 override async download(_key:string):Promise<string>{void _key;
  // Legacy signed-url endpoint must not bypass authenticated streaming for R2.
  throw new AppError('AUDIO_SIGNED_URL_DISABLED',410);
 }
 override async openAudio(key:string){this.assertKey(key);return super.openAudio(key);}
 private assertKey(key:string){
  if(!/^session-audio\/[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(?:wav|m4a)$/.test(key))throw new Error('INVALID_STORAGE_KEY');
 }
}
