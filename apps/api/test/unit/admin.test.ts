import { describe,it,expect } from 'vitest';
import { encodeBase32,decodeBase32,totp,verifyTotp } from '../../src/modules/admin/totp.js';
const key=encodeBase32(Buffer.from('12345678901234567890'));
describe('RFC 6238 TOTP',()=>{
 it.each([[59,'94287082'],[1111111109,'07081804'],[1111111111,'14050471'],[1234567890,'89005924'],[2000000000,'69279037'],[20000000000,'65353130']] as const)('matches the independent RFC vector at %s', (seconds,expected)=>{expect(totp(key,Math.floor(seconds/30),8)).toBe(expected);});
 it('uses canonical base32 and a bounded clock window',()=>{
  expect(key).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');expect(decodeBase32(key).toString()).toBe('12345678901234567890');
  const now=1234567890000,c=Math.floor(now/30000);expect(verifyTotp(key,totp(key,c),now)).toBe(c);
  expect(verifyTotp(key,totp(key,c-1),now)).toBe(c-1);expect(verifyTotp(key,totp(key,c+1),now)).toBe(c+1);
  expect(verifyTotp(key,totp(key,c-2),now)).toBeNull();expect(verifyTotp(key,'12345',now)).toBeNull();expect(()=>decodeBase32('invalid')).toThrow();
 });
});
