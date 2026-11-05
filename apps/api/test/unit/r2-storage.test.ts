import {Readable} from 'node:stream';
import {randomBytes} from 'node:crypto';
import {expect,it,vi} from 'vitest';
import {S3Client,HeadBucketCommand,PutObjectCommand,DeleteObjectCommand,GetObjectCommand} from '@aws-sdk/client-s3';
import {loadStorageConfig} from '../../src/infrastructure/storage/service.js';
import {R2PrivateStorage} from '../../src/infrastructure/storage/r2.js';
import {LocalKeyProvider} from '../../src/infrastructure/crypto/providers.js';
import {encryptAudioObject} from '../../src/infrastructure/storage/encrypted-audio.js';

const safeKey='session-audio/01996c00-0000-7000-8000-000000000001.wav';
const validConfig={STORAGE_PROVIDER:'r2',R2_ACCOUNT_ID:'a'.repeat(32),R2_BUCKET:'acolira-audios-stage',R2_ACCESS_KEY_ID:'test-key',R2_SECRET_ACCESS_KEY:'test-secret',R2_PRIVATE_BUCKET_CONFIRMED:'true'};
it('rejects incomplete or unreviewed R2 config and disables cleanup by default',()=>{
 expect(()=>loadStorageConfig({...validConfig,R2_PRIVATE_BUCKET_CONFIRMED:'false'})).toThrow('private bucket review');
 expect(()=>loadStorageConfig({...validConfig,R2_ACCOUNT_ID:'bad'})).toThrow('R2 configuration');
 expect(()=>loadStorageConfig({...validConfig,STORAGE_CLEANUP_ENABLED:'true'})).toThrow('cleanup review');
 expect(loadStorageConfig(validConfig).STORAGE_CLEANUP_ENABLED).toBe(false);
 expect(loadStorageConfig({...validConfig,STORAGE_CLEANUP_ENABLED:'true',R2_CLEANUP_ACK:'true'}).STORAGE_CLEANUP_ENABLED).toBe(true);
});
it('checks reachability without unsupported bucket ACL/policy and puts private objects without SSE header',async()=>{
 const client=new S3Client({region:'auto'}),send=vi.spyOn(client,'send').mockResolvedValue({} as never);
 const storage=new R2PrivateStorage(client,'acolira-audios-stage',false);
 await storage.assertPrivate();expect(send.mock.calls[0]![0]).toBeInstanceOf(HeadBucketCommand);
 const bytes=Buffer.alloc(44);await storage.put(safeKey,bytes);
 const put=send.mock.calls[1]![0] as PutObjectCommand;
 expect(put).toBeInstanceOf(PutObjectCommand);
 expect(put.input).toMatchObject({Key:safeKey,ContentType:'audio/wav',CacheControl:'private, no-store'});
 expect(put.input.ServerSideEncryption).toBeUndefined();
 await expect(storage.remove(safeKey)).rejects.toThrow('not approved');
 await expect(storage.download(safeKey)).rejects.toMatchObject({statusCode:410});
 expect(send).toHaveBeenCalledTimes(2);client.destroy();
});
it('requires explicit cleanup approval before deleting and only accepts audio keys',async()=>{
 const client=new S3Client({region:'auto'}),send=vi.spyOn(client,'send').mockResolvedValue({} as never);
 const storage=new R2PrivateStorage(client,'acolira-audios-stage',true);
 await storage.remove(safeKey);expect(send.mock.calls[0]![0]).toBeInstanceOf(DeleteObjectCommand);
 await expect(storage.remove('other/secret')).rejects.toThrow('INVALID_STORAGE_KEY');
 expect(send).toHaveBeenCalledTimes(1);client.destroy();
});
it('reads a bounded object using the backend service, never producing a signed URL',async()=>{
 const client=new S3Client({region:'auto'}),send=vi.spyOn(client,'send');
 const body=Readable.from([Buffer.alloc(44)]);
 send.mockResolvedValueOnce({ContentLength:44,Body:body} as never);
 const storage=new R2PrivateStorage(client,'acolira-audios-stage',false);
 const result=await storage.openAudio(safeKey);
 expect(result.size).toBe(44);expect(result.body).toBe(body);
 expect(send.mock.calls[0]![0]).toBeInstanceOf(GetObjectCommand);
 send.mockResolvedValueOnce({
  ContentLength: 12595213,
  Body: Readable.from([Buffer.alloc(1)])
} as never);
 await expect(storage.openAudio(safeKey)).rejects.toThrow('INVALID_STORED_AUDIO');client.destroy();
});

it('fails closed on R2 read provider errors without returning an object URL',async()=>{
 const client=new S3Client({region:'auto'}),send=vi.spyOn(client,'send').mockRejectedValue(new Error('private provider failure'));
 const storage=new R2PrivateStorage(client,'acolira-audios-stage',false);
 await expect(storage.openAudio(safeKey)).rejects.toThrow('private provider failure');
 await expect(storage.download(safeKey)).rejects.toMatchObject({code:'AUDIO_SIGNED_URL_DISABLED'});
 expect(send).toHaveBeenCalledTimes(1);client.destroy();
});

it('accepts protected AAC/M4A keys and sets the correct object MIME',async()=>{
 const client=new S3Client({region:'auto'}),send=vi.spyOn(client,'send').mockResolvedValue({} as never);
 const storage=new R2PrivateStorage(client,'acolira-audios-stage',false);
 const m4aKey=safeKey.replace('.wav','.m4a');
 await storage.put(m4aKey,Buffer.alloc(128));
 const command=send.mock.calls[0]![0] as PutObjectCommand;
 expect(command.input).toMatchObject({Key:m4aKey,ContentType:'audio/mp4',CacheControl:'private, no-store'});
 await expect(storage.put(m4aKey.replace('.m4a','.mp3'),Buffer.alloc(128))).rejects.toThrow('INVALID_STORAGE_KEY');
 client.destroy();
});

it('stores encrypted audio as opaque binary even when the existing object key ends in m4a',async()=>{
 const client=new S3Client({region:'auto'}),send=vi.spyOn(client,'send').mockResolvedValue({} as never);
 const storage=new R2PrivateStorage(client,'acolira-audios-stage',false);
 const keys=new LocalKeyProvider(new Map([['test-v1',randomBytes(32)]]),'test-v1');
 const file=await encryptAudioObject(Buffer.alloc(128),safeKey.replace('.wav','.m4a'),keys);
 await storage.put(safeKey.replace('.wav','.m4a'),file);
 const cmd=send.mock.calls[0]![0] as PutObjectCommand;
 expect(cmd.input.ContentType).toBe('application/octet-stream');
 expect(cmd.input.CacheControl).toBe('private, no-store');
 client.destroy();
});
