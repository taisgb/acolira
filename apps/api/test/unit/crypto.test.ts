import { randomBytes } from 'node:crypto';
import { describe,expect,it,vi } from 'vitest';
import { v7 } from 'uuid';
import { KMSClient } from '@aws-sdk/client-kms';
import { CryptoService } from '../../src/infrastructure/crypto/service.js';
import { LocalKeyProvider,AwsKmsKeyProvider } from '../../src/infrastructure/crypto/providers.js';
import { loadCareConfig } from '../../src/modules/care/config.js';
const old=randomBytes(32),current=randomBytes(32);
const binding={resource:'session-item' as const,patientId:v7(),id:v7()};
const crypto=new CryptoService(new LocalKeyProvider(new Map([['old',old]]),'old'));
describe('authenticated envelope encryption',()=>{
  it('roundtrips Unicode without storing plaintext and randomizes identical content',async()=>{
    const text='Conteúdo privado: ação e emoção 🔒';
    const a=await crypto.encrypt(text,binding);const b=await crypto.encrypt(text,binding);
    expect(a).not.toEqual(b);expect(JSON.stringify(a)).not.toContain(text);expect(await crypto.decrypt(a,binding)).toBe(text);
  });
  it('binds content to resource type, owner and record ID',async()=>{
    const box=await crypto.encrypt('private',binding);
    for(const other of [{...binding,id:v7()},{...binding,patientId:v7()},{...binding,resource:'emotional-record' as const}])await expect(crypto.decrypt(box,other)).rejects.toThrow();
  });
  it.each(['ciphertext','nonce','tag'] as const)('rejects tampered %s',async field=>{
    const box=await crypto.encrypt('private',binding);const bytes=Buffer.from(box[field],'base64');bytes[0]=bytes[0]!^1;
    await expect(crypto.decrypt({...box,[field]:bytes.toString('base64')},binding)).rejects.toThrow();
  });
  it('supports a keyring during rotation and refuses an unknown retired key',async()=>{
    const box=await crypto.encrypt('private',binding);
    const rotated=new CryptoService(new LocalKeyProvider(new Map([['old',old],['current',current]]),'current'));
    expect(await rotated.decrypt(box,binding)).toBe('private');expect((await rotated.encrypt('new',binding)).wrapped.keyId).toBe('current');
    await expect(new CryptoService(new LocalKeyProvider(new Map([['current',current]]),'current')).decrypt(box,binding)).rejects.toThrow();
  });
  it('binds KMS requests to an opaque context digest and restricts key IDs',async()=>{
    const keyId='arn:aws:kms:us-east-1:123456789012:key/11111111-1111-4111-8111-111111111111';
    const client=new KMSClient({region:'us-east-1'});
    const send=vi.spyOn(client,'send');send.mockResolvedValueOnce({KeyId:keyId,CiphertextBlob:randomBytes(100)} as never);
    const provider=new AwsKmsKeyProvider(client,keyId,new Set([keyId]));
    await provider.wrap(randomBytes(32),'opaque-binding');
    expect(send.mock.calls[0]![0].input).toMatchObject({KeyId:keyId,EncryptionContext:{application:'acolira',binding:'opaque-binding'}});
    await expect(provider.unwrap({keyId:'untrusted',blob:'AA=='},'opaque-binding')).rejects.toThrow('Unknown KMS key');
    send.mockRestore();client.destroy();
  });
  it('refuses local keys and insecure delivery in deployed environments',()=>{
    const env={LOCAL_CRYPTO_KEYS_JSON:JSON.stringify({v1:randomBytes(32).toString('base64')})};
    expect(loadCareConfig(env).CRYPTO_PROVIDER).toBe('local');
    expect(()=>loadCareConfig({...env,NODE_ENV:'production'})).toThrow();
    expect(()=>loadCareConfig({})).toThrow('Missing local encryption key');
    expect(()=>loadCareConfig({...env,JWT_SECRET_BASE64:JSON.parse(env.LOCAL_CRYPTO_KEYS_JSON).v1})).toThrow('Signing and encryption keys must differ');
  });
});
