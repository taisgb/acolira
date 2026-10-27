import {describe,it,expect} from 'vitest';
import {permittedPath,publicPath,sameOrigin} from '../../src/lib/gateway';
describe('professional notification gateway preparation',()=>{
 it.each(['/me/notification-preferences','/me/notifications','/me/notifications/01a15a15-1482-74a9-aa2a-0c8d4ee7d6c7/read'])('keeps %s private',path=>{
  expect(permittedPath(path)).toBe(true);expect(publicPath(path)).toBe(false);
 });
 it('retains CSRF and traversal restrictions',()=>{
  expect(sameOrigin(new Request('http://localhost:5173/api/backend/me/notifications',{headers:{origin:'https://untrusted.example'}}))).toBe(false);
  expect(permittedPath('/me/../admin/users')).toBe(false);
 });
});
