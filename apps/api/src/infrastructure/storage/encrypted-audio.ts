import {createHash,randomBytes} from 'node:crypto';
import {Readable} from 'node:stream';
import {z} from 'zod';
import {AppError} from '../../shared/errors.js';
import {decryptGcm,encryptGcm,type KeyProvider} from '../crypto/service.js';
import type {PrivateAudioStream,PrivateStorage} from './service.js';

/**
 * Audio-at-rest envelope v1. The R2/S3 object is NOT a WAV/M4A despite its
 * historical object key extension. No plaintext audio or master key is stored
 * in this header. A new random AES-256-GCM data key is used for every object.
 *
 * Binary format: 8-byte magic | uint32 BE header length | JSON header | GCM ciphertext.
 * The GCM associated data includes the complete object key (anti-swap binding).
 */
const MAGIC=Buffer.from('ACLAUD01','ascii');
const HEADER_LIMIT=12288;
const MAX_AUDIO_SIZE=12582912;
const MAX_STORED_SIZE=MAX_AUDIO_SIZE+HEADER_LIMIT+12;
const wrappedSchema=z.strictObject({keyId:z.string().min(1).max(2048),blob:z.string().min(8).max(8192)});
const headerSchema=z.strictObject({v:z.literal(1),nonce:z.string().min(16).max(32),tag:z.string().min(20).max(32),wrapped:wrappedSchema});

type Header=z.infer<typeof headerSchema>;
export type AudioEncryptionConfig={mode:'disabled'|'required';allowLegacyPlaintext:boolean};
export function loadAudioEncryptionConfig(env:NodeJS.ProcessEnv=process.env):AudioEncryptionConfig {
 const value=z.object({
  AUDIO_ENCRYPTION_MODE:z.enum(['disabled','required']).default('disabled'),
  AUDIO_ALLOW_LEGACY_PLAINTEXT:z.enum(['true','false']).default('false')
 }).parse(env);
 const deployed=['staging','production'].includes(env.NODE_ENV??'');
 if(deployed && env.STORAGE_PROVIDER!=='disabled' && value.AUDIO_ENCRYPTION_MODE!=='required')throw new Error('Audio at-rest encryption is required in deployed environments');
 if(deployed && value.AUDIO_ALLOW_LEGACY_PLAINTEXT==='true')throw new Error('Unencrypted legacy audio is not permitted in deployed environments');
 if(value.AUDIO_ENCRYPTION_MODE==='disabled' && value.AUDIO_ALLOW_LEGACY_PLAINTEXT==='true')throw new Error('Legacy plaintext flag requires encryption mode');
 return {mode:value.AUDIO_ENCRYPTION_MODE,allowLegacyPlaintext:value.AUDIO_ALLOW_LEGACY_PLAINTEXT==='true'};
}

export function isEncryptedAudio(bytes:Uint8Array):boolean {
 return bytes.length>=MAGIC.length && Buffer.from(bytes.subarray(0,MAGIC.length)).equals(MAGIC);
}
function aadFor(key:string):Buffer {return Buffer.from(JSON.stringify(['acolira/audio/storage',1,key]),'utf8');}
function wrappingBinding(aad:Buffer):string {return createHash('sha256').update(aad).digest('hex');}
function strictBase64(value:string,expected:number):Buffer {
 if(!/^[A-Za-z0-9+/]+={0,2}$/.test(value))throw new Error('INVALID_AUDIO_ENVELOPE');
 const decoded=Buffer.from(value,'base64');
 if(decoded.length!==expected || decoded.toString('base64')!==value)throw new Error('INVALID_AUDIO_ENVELOPE');
 return decoded;
}
export async function encryptAudioObject(plaintext:Buffer,key:string,provider:KeyProvider):Promise<Buffer> {
 if(plaintext.length<44 || plaintext.length>MAX_AUDIO_SIZE)throw new Error('INVALID_AUDIO_LENGTH');
 const dek=randomBytes(32),aad=aadFor(key);
 try {
  const box=encryptGcm(dek,plaintext,aad);
  const wrapped=await provider.wrap(dek,wrappingBinding(aad));
  const header:Header={v:1,nonce:box.nonce.toString('base64'),tag:box.tag.toString('base64'),wrapped};
  const headerBytes=Buffer.from(JSON.stringify(header),'utf8');
  if(headerBytes.length>HEADER_LIMIT)throw new Error('INVALID_AUDIO_ENVELOPE');
  const prefix=Buffer.alloc(12);MAGIC.copy(prefix,0);prefix.writeUInt32BE(headerBytes.length,8);
  return Buffer.concat([prefix,headerBytes,box.ciphertext]);
 } finally {dek.fill(0);}
}
export async function decryptAudioObject(bytes:Buffer,key:string,provider:KeyProvider):Promise<Buffer> {
 if(!isEncryptedAudio(bytes) || bytes.length<12+44 || bytes.length>MAX_STORED_SIZE)throw new Error('INVALID_AUDIO_ENVELOPE');
 const headerLength=bytes.readUInt32BE(8);
 if(headerLength<2 || headerLength>HEADER_LIMIT || 12+headerLength>=bytes.length)throw new Error('INVALID_AUDIO_ENVELOPE');
 let decoded:unknown;
 try {decoded=JSON.parse(bytes.toString('utf8',12,12+headerLength));}
 catch {throw new Error('INVALID_AUDIO_ENVELOPE');}
 const header=headerSchema.parse(decoded);
 const nonce=strictBase64(header.nonce,12),tag=strictBase64(header.tag,16);
 const ciphertext=bytes.subarray(12+headerLength);
 if(ciphertext.length<44 || ciphertext.length>MAX_AUDIO_SIZE)throw new Error('INVALID_AUDIO_ENVELOPE');
 const aad=aadFor(key);
 const dek=await provider.unwrap(header.wrapped,wrappingBinding(aad));
 try {
  if(dek.length!==32)throw new Error('INVALID_AUDIO_KEY');
  return decryptGcm(dek,nonce,tag,ciphertext,aad);
 } finally {dek.fill(0);}
}

interface UnderlyingAudioStore extends PrivateStorage {
 assertPrivate():Promise<void>;
 assertUnversioned():Promise<void>;
 listAudio(cursor?:string):Promise<{objects:{key:string;modified:Date}[];cursor?:string}>;
 openAudio(key:string):Promise<PrivateAudioStream>;
}
async function readBounded(stream:PrivateAudioStream):Promise<Buffer> {
 if(stream.size<44 || stream.size>MAX_STORED_SIZE){stream.body.destroy();throw new Error('INVALID_STORED_AUDIO');}
 const chunks:Buffer[]=[];let total=0;
 try {
  for await (const part of stream.body) {
   if(!Buffer.isBuffer(part) && !(part instanceof Uint8Array))throw new Error('INVALID_STORED_AUDIO');
   const chunk=Buffer.from(part);total+=chunk.length;
   if(total>MAX_STORED_SIZE || total>stream.size)throw new Error('INVALID_STORED_AUDIO');
   chunks.push(chunk);
  }
  if(total!==stream.size)throw new Error('INVALID_STORED_AUDIO');
  return Buffer.concat(chunks,total);
 } catch(error) {stream.body.destroy();throw error;}
}
/**
 * Transparent protection at storage boundary. All production writes are
 * encrypted. Legacy WAV/M4A can be enabled for a LOCAL migration only.
 * Always stream through the authenticated API; never issue signed URLs.
 */
export class EncryptedAudioStorage implements PrivateStorage {
 constructor(private readonly inner:UnderlyingAudioStore,private readonly keys:KeyProvider,private readonly allowLegacyPlaintext=false) {}
 assertPrivate(){return this.inner.assertPrivate();}
 assertUnversioned(){return this.inner.assertUnversioned();}
 listAudio(cursor?:string){return this.inner.listAudio(cursor);}
 remove(key:string){return this.inner.remove(key);}
 download(_key:string):Promise<string>{void _key;return Promise.reject(new AppError('AUDIO_SIGNED_URL_DISABLED',410));}
 /** Startup self-check: verifies wrapping/decryption without touching the remote bucket. */
 async assertReady():Promise<void>{
  const key='session-audio/01996c00-0000-7000-8000-000000000001.wav';
  const probe=randomBytes(44);
  const encoded=await encryptAudioObject(probe,key,this.keys);
  const decoded=await decryptAudioObject(encoded,key,this.keys);
  try {if(!decoded.equals(probe))throw new Error('AUDIO_ENCRYPTION_UNAVAILABLE');}
  finally {probe.fill(0);decoded.fill(0);}
 }
 async put(key:string,bytes:Buffer):Promise<void>{
  const encrypted=await encryptAudioObject(bytes,key,this.keys);
  await this.inner.put(key,encrypted);
 }
 async openAudio(key:string):Promise<PrivateAudioStream>{
  const stored=await this.inner.openAudio(key);
  const bytes=await readBounded(stored);
  let output:Buffer;
  if(isEncryptedAudio(bytes))output=await decryptAudioObject(bytes,key,this.keys);
  else {
   if(!this.allowLegacyPlaintext)throw new Error('AUDIO_LEGACY_NOT_ENCRYPTED');
   // A narrowly scoped, opt-in local-only read path for migrating old objects.
   const wav=bytes.toString('ascii',0,4)==='RIFF' && bytes.toString('ascii',8,12)==='WAVE';
   const m4a=bytes.length>=16 && bytes.toString('ascii',4,8)==='ftyp';
   if(!wav && !m4a)throw new Error('INVALID_LEGACY_AUDIO');
   output=bytes;
  }
  return {body:Readable.from([output]),size:output.length};
 }
}
