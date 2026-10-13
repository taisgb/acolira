import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';

const wrappedSchema = z.strictObject({keyId:z.string().min(1).max(2048),blob:z.string().base64().max(8192)});
const envelopeSchema = z.strictObject({v:z.literal(1),nonce:z.string().base64(),tag:z.string().base64(),ciphertext:z.string().base64().max(100000),wrapped:wrappedSchema});
export type WrappedKey = z.infer<typeof wrappedSchema>;
export type Envelope = z.infer<typeof envelopeSchema>;
export type Binding = {resource:'care-goal'|'care-goal-observation'|'care-email'|'account-email'|'sync-operation'|'emotional-record'|'session-item'|'admin-mfa'|'recovery-email'|'tool-assignment'|'tool-session'|'tool-answer'|'tool-mutation'|'tool-feedback'|'product-feedback'|'push-token';patientId:string;id:string};
export interface KeyProvider { wrap(key:Buffer,binding:string):Promise<WrappedKey>; unwrap(wrapped:WrappedKey,binding:string):Promise<Buffer> }
export function encryptGcm(key:Buffer,plaintext:Buffer,aad:Buffer) {
  const nonce=randomBytes(12); const cipher=createCipheriv('aes-256-gcm',key,nonce,{authTagLength:16});
  cipher.setAAD(aad);
  return {nonce,ciphertext:Buffer.concat([cipher.update(plaintext),cipher.final()]),tag:cipher.getAuthTag()};
}
export function decryptGcm(key:Buffer,nonce:Buffer,tag:Buffer,ciphertext:Buffer,aad:Buffer) {
  if(key.length!==32 || nonce.length!==12 || tag.length!==16) throw new Error('Invalid encrypted value');
  const cipher=createDecipheriv('aes-256-gcm',key,nonce,{authTagLength:16}); cipher.setAAD(aad); cipher.setAuthTag(tag);
  return Buffer.concat([cipher.update(ciphertext),cipher.final()]);
}
export class CryptoService {
  constructor(private readonly provider:KeyProvider) {}
  private aad(binding:Binding) { return Buffer.from(JSON.stringify([1,binding.resource,binding.patientId,binding.id])); }
  async encrypt(plaintext:string,binding:Binding):Promise<Envelope> {
    const key=randomBytes(32); const aad=this.aad(binding); const input=Buffer.from(plaintext);
    try {
      const encrypted=encryptGcm(key,input,aad);
      const wrapped=await this.provider.wrap(key,createHash('sha256').update(aad).digest('hex'));
      return {v:1,nonce:encrypted.nonce.toString('base64'),tag:encrypted.tag.toString('base64'),ciphertext:encrypted.ciphertext.toString('base64'),wrapped};
    } finally {key.fill(0);input.fill(0);}
  }
  async decrypt(value:unknown,binding:Binding):Promise<string> {
    const envelope=envelopeSchema.parse(value); const aad=this.aad(binding);
    const key=await this.provider.unwrap(envelope.wrapped,createHash('sha256').update(aad).digest('hex'));
    let plaintext:Buffer|undefined;
    try {
      plaintext=decryptGcm(key,Buffer.from(envelope.nonce,'base64'),Buffer.from(envelope.tag,'base64'),Buffer.from(envelope.ciphertext,'base64'),aad);
      return plaintext.toString('utf8');
    } finally {key.fill(0);plaintext?.fill(0);}
  }
}
