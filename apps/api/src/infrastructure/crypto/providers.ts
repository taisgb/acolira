import { DecryptCommand, EncryptCommand, KMSClient } from '@aws-sdk/client-kms';
import { decryptGcm, encryptGcm, type KeyProvider, type WrappedKey } from './service.js';

export class LocalKeyProvider implements KeyProvider {
  constructor(private readonly keys:ReadonlyMap<string,Buffer>,private readonly current:string) {
    if(!keys.has(current) || [...keys.values()].some(k=>k.length!==32)) throw new Error('Invalid local key configuration');
  }
  async wrap(key:Buffer,binding:string):Promise<WrappedKey> {
    const box=encryptGcm(this.keys.get(this.current)!,key,Buffer.from(binding));
    return {keyId:this.current,blob:Buffer.concat([box.nonce,box.tag,box.ciphertext]).toString('base64')};
  }
  async unwrap(wrapped:WrappedKey,binding:string):Promise<Buffer> {
    const master=this.keys.get(wrapped.keyId); const bytes=Buffer.from(wrapped.blob,'base64');
    if(!master || bytes.length!==60) throw new Error('Unknown wrapping key');
    return decryptGcm(master,bytes.subarray(0,12),bytes.subarray(12,28),bytes.subarray(28),Buffer.from(binding));
  }
}
export class AwsKmsKeyProvider implements KeyProvider {
  constructor(private readonly client:KMSClient,private readonly current:string,private readonly allowed:ReadonlySet<string>) {
    if(!allowed.has(current)) throw new Error('Invalid KMS key configuration');
  }
  async wrap(key:Buffer,binding:string):Promise<WrappedKey> {
    const response=await this.client.send(new EncryptCommand({KeyId:this.current,Plaintext:key,EncryptionContext:{application:'acolira',binding}}));
    if(!response.CiphertextBlob || !response.KeyId || !this.allowed.has(response.KeyId)) throw new Error('KMS encryption failed');
    return {keyId:response.KeyId,blob:Buffer.from(response.CiphertextBlob).toString('base64')};
  }
  async unwrap(wrapped:WrappedKey,binding:string):Promise<Buffer> {
    if(!this.allowed.has(wrapped.keyId)) throw new Error('Unknown KMS key');
    const response=await this.client.send(new DecryptCommand({KeyId:wrapped.keyId,CiphertextBlob:Buffer.from(wrapped.blob,'base64'),EncryptionContext:{application:'acolira',binding}}));
    try {
      if(response.KeyId!==wrapped.keyId || response.Plaintext?.length!==32) throw new Error('KMS decryption failed');
      return Buffer.from(response.Plaintext);
    } finally {response.Plaintext?.fill(0);}
  }
}
