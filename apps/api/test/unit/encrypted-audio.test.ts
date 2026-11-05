import {randomBytes} from 'node:crypto';
import {Readable} from 'node:stream';
import {describe,it,expect} from 'vitest';
import {LocalKeyProvider} from '../../src/infrastructure/crypto/providers.js';
import {EncryptedAudioStorage,encryptAudioObject,decryptAudioObject,isEncryptedAudio,loadAudioEncryptionConfig} from '../../src/infrastructure/storage/encrypted-audio.js';

const a='session-audio/01996c00-0000-7000-8000-000000000001.m4a';
const b='session-audio/01996c00-0000-7000-8000-000000000002.m4a';
const keys=new LocalKeyProvider(new Map([['test-v1',randomBytes(32)]]),'test-v1');
const sample=Buffer.concat([Buffer.from('00000018667479706d703432', 'hex'),randomBytes(512)]);

class FakePrivateStore {
 readonly objects=new Map<string,Buffer>();
 async assertPrivate(){}
 async assertUnversioned(){}
 async listAudio(){return {objects:[]};}
 async put(key:string,bytes:Buffer){this.objects.set(key,Buffer.from(bytes));}
 async remove(key:string){this.objects.delete(key);}
 async download(){return 'https://must-never-be-returned.invalid/';}
 async openAudio(key:string){const data=this.objects.get(key);if(!data)throw Error('NOT_FOUND');return {size:data.length,body:Readable.from([data])};}
}
async function contents(body:Readable):Promise<Buffer>{const chunks:Buffer[]=[];for await(const chunk of body)chunks.push(Buffer.from(chunk));return Buffer.concat(chunks);}

describe('encryption of private audio at rest',()=>{
 it('encrypts every object with a unique DEK, and decrypts only with its bound key',async()=>{
  const blob1=await encryptAudioObject(sample,a,keys),blob2=await encryptAudioObject(sample,a,keys);
  expect(isEncryptedAudio(blob1)).toBe(true);
  expect(blob1.includes(sample)).toBe(false);
  expect(blob1.equals(blob2)).toBe(false);
  expect(await decryptAudioObject(blob1,a,keys)).toEqual(sample);
  await expect(decryptAudioObject(blob1,b,keys)).rejects.toThrow();
 });
 it('rejects modification, truncation, wrong keys and corrupted headers',async()=>{
  const blob=await encryptAudioObject(sample,a,keys);
  const changed=Buffer.from(blob);changed[changed.length-1]=changed[changed.length-1]! ^ 1;
  await expect(decryptAudioObject(changed,a,keys)).rejects.toThrow();
  await expect(decryptAudioObject(blob.subarray(0,50),a,keys)).rejects.toThrow();
  const modifiedHeader=Buffer.from(blob);modifiedHeader[8]=255;
  await expect(decryptAudioObject(modifiedHeader,a,keys)).rejects.toThrow();
  const wrong=new LocalKeyProvider(new Map([['test-v1',randomBytes(32)]]),'test-v1');
  await expect(decryptAudioObject(blob,a,wrong)).rejects.toThrow();
 });
 it('stores only ciphertext and returns only authenticated plaintext',async()=>{
  const raw=new FakePrivateStore(),storage=new EncryptedAudioStorage(raw,keys);
  await storage.assertReady();
  await storage.put(a,sample);
  const stored=raw.objects.get(a)!;
  expect(isEncryptedAudio(stored)).toBe(true);
  expect(stored.includes(sample)).toBe(false);
  const result=await storage.openAudio(a);
  expect(result.size).toBe(sample.length);
  expect(await contents(result.body)).toEqual(sample);
  await expect(storage.download(a)).rejects.toMatchObject({code:'AUDIO_SIGNED_URL_DISABLED'});
  await storage.remove(a);
  expect(raw.objects.size).toBe(0);
 });
 it('fails closed for legacy plaintext unless local migration access is explicitly enabled',async()=>{
  const raw=new FakePrivateStore();
  const plain=Buffer.concat([Buffer.from('RIFF'),Buffer.alloc(4),Buffer.from('WAVE'),randomBytes(100)]);
  await raw.put(a,plain);
  await expect(new EncryptedAudioStorage(raw,keys).openAudio(a)).rejects.toThrow('AUDIO_LEGACY_NOT_ENCRYPTED');
  const migration=new EncryptedAudioStorage(raw,keys,true);
  expect(await contents((await migration.openAudio(a)).body)).toEqual(plain);
  await migration.put(a,plain);
  expect(isEncryptedAudio(raw.objects.get(a)!)).toBe(true);
 });
 it('enforces encrypted storage in deployed environments and forbids legacy exception',()=>{
  expect(()=>loadAudioEncryptionConfig({NODE_ENV:'production',STORAGE_PROVIDER:'r2'})).toThrow('required');
  expect(()=>loadAudioEncryptionConfig({NODE_ENV:'staging',STORAGE_PROVIDER:'r2',AUDIO_ENCRYPTION_MODE:'required',AUDIO_ALLOW_LEGACY_PLAINTEXT:'true'})).toThrow('not permitted');
  expect(loadAudioEncryptionConfig({STORAGE_PROVIDER:'r2',AUDIO_ENCRYPTION_MODE:'required'})).toEqual({mode:'required',allowLegacyPlaintext:false});
 });
});
