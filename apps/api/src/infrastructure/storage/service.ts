import { S3Client,ListObjectsV2Command,GetBucketVersioningCommand,GetBucketAclCommand,GetBucketPolicyCommand,PutObjectCommand,DeleteObjectCommand,GetObjectCommand } from '@aws-sdk/client-s3';
import { Readable } from 'node:stream';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { z } from 'zod';
import {isEncryptedAudio} from './encrypted-audio.js';
const mimeForAudioKey=(key:string)=>key.endsWith('.m4a')?'audio/mp4':'audio/wav';
const filenameForAudioKey=(key:string)=>key.endsWith('.m4a')?'audio.m4a':'audio.wav';
export type PrivateAudioStream = {body:Readable;size:number};
export interface PrivateStorage {put(key:string,bytes:Buffer):Promise<void>;remove(key:string):Promise<void>;download(key:string):Promise<string>;openAudio?(key:string):Promise<PrivateAudioStream>}
export function loadStorageConfig(env:NodeJS.ProcessEnv=process.env) {
 const config=z.object({STORAGE_PROVIDER:z.enum(['disabled','s3','r2']).default('disabled'),S3_BUCKET:z.string().default(''),S3_REGION:z.string().default(''),S3_ENDPOINT:z.string().default(''),STORAGE_CLEANUP_ENABLED:z.enum(['true','false']).default('false').transform(v=>v==='true'),AUDIO_RETENTION_DAYS:z.coerce.number().int().min(1).max(3650).default(30),STORAGE_CLEANUP_POLL_MS:z.coerce.number().int().min(1000).max(60000).default(5000),S3_FORCE_PATH_STYLE:z.enum(['true','false']).default('false'),R2_ACCOUNT_ID:z.string().default(''),R2_BUCKET:z.string().default(''),R2_ACCESS_KEY_ID:z.string().default(''),R2_SECRET_ACCESS_KEY:z.string().default(''),R2_PRIVATE_BUCKET_CONFIRMED:z.enum(['true','false']).default('false'),R2_CLEANUP_ACK:z.enum(['true','false']).default('false')}).parse(env);
 if(config.STORAGE_PROVIDER==='s3') {
  if(!config.S3_BUCKET || !config.S3_REGION)throw new Error('Storage configuration required');
  if(config.S3_ENDPOINT){const url=new URL(config.S3_ENDPOINT);if(url.protocol!=='https:' || url.username || url.password || url.search || url.hash)throw new Error('HTTPS storage endpoint required');}
 }
 if(config.STORAGE_PROVIDER==='r2') {
  if(!/^[a-f0-9]{32}$/i.test(config.R2_ACCOUNT_ID) || !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(config.R2_BUCKET) || !config.R2_ACCESS_KEY_ID || !config.R2_SECRET_ACCESS_KEY)throw new Error('R2 configuration required');
  // R2 does not expose S3 ACL/policy inspection. Explicit console audit required.
  if(config.R2_PRIVATE_BUCKET_CONFIRMED!=='true')throw new Error('R2 private bucket review required');
  if(config.STORAGE_CLEANUP_ENABLED && config.R2_CLEANUP_ACK!=='true')throw new Error('R2 cleanup review required');
 }
 if(config.STORAGE_CLEANUP_ENABLED && config.STORAGE_PROVIDER==='disabled')throw new Error('Cleanup requires private object storage');
 return config;
}
export class S3PrivateStorage implements PrivateStorage {
 constructor(protected readonly client:S3Client,protected readonly bucket:string) {}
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
 async put(key:string,bytes:Buffer) {await this.client.send(new PutObjectCommand({Bucket:this.bucket,Key:key,Body:bytes,ContentType:isEncryptedAudio(bytes)?'application/octet-stream':mimeForAudioKey(key),ServerSideEncryption:'AES256'}));}
 async remove(key:string) {await this.assertUnversioned();await this.client.send(new DeleteObjectCommand({Bucket:this.bucket,Key:key}));}
 async download(key:string) {return getSignedUrl(this.client,new GetObjectCommand({Bucket:this.bucket,Key:key,ResponseContentType:mimeForAudioKey(key),ResponseContentDisposition:`attachment; filename="${filenameForAudioKey(key)}"`}),{expiresIn:60});}
 async openAudio(key:string):Promise<PrivateAudioStream> {
  const response=await this.client.send(new GetObjectCommand({Bucket:this.bucket,Key:key}));
  const size=response.ContentLength;
  if(typeof size!=='number' || size<44 || size>12595212 || !(response.Body instanceof Readable)) {
   if(response.Body instanceof Readable)response.Body.destroy();
   throw new Error('INVALID_STORED_AUDIO');
  }
  return {body:response.Body,size};
 }
}
