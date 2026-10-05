import { S3Client,ListObjectsV2Command,GetBucketVersioningCommand,GetBucketAclCommand,GetBucketPolicyCommand,PutObjectCommand,DeleteObjectCommand,GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { z } from 'zod';
export interface PrivateStorage {put(key:string,bytes:Buffer):Promise<void>;remove(key:string):Promise<void>;download(key:string):Promise<string>}
export function loadStorageConfig(env:NodeJS.ProcessEnv=process.env) {
 const config=z.object({STORAGE_PROVIDER:z.enum(['disabled','s3']).default('disabled'),S3_BUCKET:z.string().default(''),S3_REGION:z.string().default(''),S3_ENDPOINT:z.string().default(''),STORAGE_CLEANUP_ENABLED:z.enum(['true','false']).default('false').transform(v=>v==='true'),STORAGE_CLEANUP_POLL_MS:z.coerce.number().int().min(1000).max(60000).default(5000),S3_FORCE_PATH_STYLE:z.enum(['true','false']).default('false')}).parse(env);
 if(config.STORAGE_PROVIDER==='s3') {
  if(!config.S3_BUCKET || !config.S3_REGION)throw new Error('Storage configuration required');
  if(config.S3_ENDPOINT){const url=new URL(config.S3_ENDPOINT);if(url.protocol!=='https:' || url.username || url.password || url.search || url.hash)throw new Error('HTTPS storage endpoint required');}
 }
 if(config.STORAGE_CLEANUP_ENABLED && config.STORAGE_PROVIDER!=='s3')throw new Error('Cleanup requires private S3 storage');
 return config;
}
export class S3PrivateStorage implements PrivateStorage {
 constructor(private readonly client:S3Client,private readonly bucket:string) {}
 async assertPrivate() {
  const acl=await this.client.send(new GetBucketAclCommand({Bucket:this.bucket}));
  if(acl.Grants?.some(g=>g.Grantee?.Type==='Group'))throw new Error('Storage bucket must be private');
  try {
   const response=await this.client.send(new GetBucketPolicyCommand({Bucket:this.bucket}));
   // Fail closed on any resource-policy Allow. Use identity policies for this private bucket.
   const policy=z.object({Statement:z.array(z.object({Effect:z.string()}))}).parse(JSON.parse(response.Policy??'{}'));
   if(policy.Statement.some(s=>s.Effect==='Allow'))throw new Error('Use identity permissions for private storage');
  } catch(error) {if(!(error instanceof Error && error.name==='NoSuchBucketPolicy'))throw error;}
 }
 async assertUnversioned() {
  const versioning=await this.client.send(new GetBucketVersioningCommand({Bucket:this.bucket}));
  if(versioning.Status)throw new Error('Cleanup requires a bucket that has never enabled versioning');
 }
 async listAudio(cursor?:string) {
  const page=await this.client.send(new ListObjectsV2Command({Bucket:this.bucket,Prefix:'session-audio/',MaxKeys:100,...(cursor?{ContinuationToken:cursor}:{})}));
  if(page.IsTruncated && (!page.NextContinuationToken || page.NextContinuationToken===cursor))throw new Error('Incomplete storage inventory');
  const objects=(page.Contents??[]).flatMap(o=>o.Key&&o.LastModified&&Number.isFinite(o.LastModified.getTime())?[{key:o.Key,modified:o.LastModified}]:[]);
  return {...(page.IsTruncated?{cursor:page.NextContinuationToken!}:{}),objects};
 }
 async put(key:string,bytes:Buffer) {await this.client.send(new PutObjectCommand({Bucket:this.bucket,Key:key,Body:bytes,ContentType:'audio/wav',ServerSideEncryption:'AES256'}));}
 async remove(key:string) {await this.assertUnversioned();await this.client.send(new DeleteObjectCommand({Bucket:this.bucket,Key:key}));}
 async download(key:string) {return getSignedUrl(this.client,new GetObjectCommand({Bucket:this.bucket,Key:key,ResponseContentType:'audio/wav',ResponseContentDisposition:'attachment; filename="audio.wav"'}),{expiresIn:60});}
}
