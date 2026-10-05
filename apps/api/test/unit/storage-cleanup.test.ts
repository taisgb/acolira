import {expect,it,vi} from 'vitest';
import {S3Client,ListObjectsV2Command,DeleteObjectCommand} from '@aws-sdk/client-s3';
import {loadStorageConfig,S3PrivateStorage} from '../../src/infrastructure/storage/service.js';
import Fastify from 'fastify';
import {registerStorageCleanup} from '../../src/infrastructure/storage/cleanup.js';

it('requires explicit enablement and private S3 configuration for cleanup',()=>{
 expect(loadStorageConfig({}).STORAGE_CLEANUP_ENABLED).toBe(false);
 expect(()=>loadStorageConfig({STORAGE_CLEANUP_ENABLED:'true'})).toThrow();
 expect(()=>loadStorageConfig({STORAGE_CLEANUP_POLL_MS:'0'})).toThrow();
 expect(loadStorageConfig({STORAGE_PROVIDER:'s3',S3_BUCKET:'test',S3_REGION:'region',STORAGE_CLEANUP_ENABLED:'true'}).STORAGE_CLEANUP_ENABLED).toBe(true);
});
it('lists only the audio prefix in bounded pages and rejects broken pagination',async()=>{
 const client=new S3Client({region:'test'}),send=vi.spyOn(client,'send'),storage=new S3PrivateStorage(client,'bucket');
 const modified=new Date();
 send.mockResolvedValueOnce({Contents:[{Key:'valid',LastModified:modified},{Key:'missing'},{Key:'invalid',LastModified:new Date(NaN)}],IsTruncated:true,NextContinuationToken:'next'} as never);
 expect(await storage.listAudio('first')).toEqual({objects:[{key:'valid',modified}],cursor:'next'});
 const command=send.mock.calls[0]![0] as ListObjectsV2Command;expect(command).toBeInstanceOf(ListObjectsV2Command);
 expect(command.input).toEqual({Bucket:'bucket',Prefix:'session-audio/',MaxKeys:100,ContinuationToken:'first'});
 send.mockResolvedValueOnce({IsTruncated:true} as never);await expect(storage.listAudio()).rejects.toThrow('Incomplete storage inventory');
 send.mockResolvedValueOnce({IsTruncated:true,NextContinuationToken:'same'} as never);await expect(storage.listAudio('same')).rejects.toThrow();
 send.mockResolvedValueOnce({} as never);expect(await storage.listAudio()).toEqual({objects:[]});client.destroy();
});
it.each(['Enabled','Suspended'])('never deletes in a %s versioning bucket',async Status=>{
 const client=new S3Client({region:'test'}),send=vi.spyOn(client,'send').mockResolvedValue({Status} as never);
 await expect(new S3PrivateStorage(client,'bucket').remove('key')).rejects.toThrow('never enabled versioning');expect(send).toHaveBeenCalledTimes(1);client.destroy();
});
it('fails closed if bucket versioning cannot be checked and deletes only after a successful check',async()=>{
 const client=new S3Client({region:'test'}),send=vi.spyOn(client,'send'),storage=new S3PrivateStorage(client,'bucket');
 send.mockRejectedValueOnce(new Error('unavailable'));await expect(storage.remove('key')).rejects.toThrow();expect(send).toHaveBeenCalledTimes(1);
 send.mockResolvedValueOnce({} as never).mockResolvedValueOnce({} as never);await storage.remove('key');
 expect(send.mock.calls[2]![0]).toBeInstanceOf(DeleteObjectCommand);expect((send.mock.calls[2]![0] as DeleteObjectCommand).input).toEqual({Bucket:'bucket',Key:'key'});client.destroy();
});
it('continues persisted deletions after listing failure and drains the active job on shutdown',async()=>{
 const app=Fastify({logger:false});let entered!:()=>void,release!:()=>void;
 const started=new Promise<void>(resolve=>{entered=resolve;}),pending=new Promise<void>(resolve=>{release=resolve;});
 const scanPage=vi.fn(async()=>{throw Error('SECRET listing error');}),deleteOne=vi.fn(async()=>{entered();await pending;return 'DELETED';});
 registerStorageCleanup(app,{scanPage,deleteOne},5);
 try {
  await app.ready();expect(scanPage).not.toHaveBeenCalled();await app.listen({host:'127.0.0.1',port:0});await started;
  let stopped=false;const closing=app.close().then(()=>{stopped=true;});await new Promise(resolve=>setTimeout(resolve,10));expect(stopped).toBe(false);
  release();await closing;await new Promise(resolve=>setTimeout(resolve,15));expect(deleteOne).toHaveBeenCalledTimes(1);
 } finally {release();await app.close();}
});
