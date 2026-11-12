import {expect,it,vi} from 'vitest';
import {createElement as h} from 'react';
import {renderToStaticMarkup as render} from 'react-dom/server';
import {Auth} from '../../src/features/auth/screens/Auth';
import {PasswordResetScreen} from '../../src/features/auth/screens/PasswordResetScreen';
import {permittedPath,publicPath,sameOrigin} from '../../src/lib/gateway';
vi.mock('next/navigation',()=>({useRouter:()=>({replace:vi.fn()}),usePathname:()=>'/admin/entrar',useSearchParams:()=>new URLSearchParams()}));
it('keeps MFA at login and links to administrator recovery',()=>{
 const html=render(h(Auth,{mode:'admin',onLogin:async()=>{}}));
 expect(html).toContain('href="/admin/recuperar"');expect(html).toContain('name="code"');
});
it('reuses recovery without requesting password or MFA code',()=>{
 const html=render(h(Auth,{mode:'admin-recuperar',onLogin:async()=>{}}));
 expect(html).toContain('name="email"');expect(html).not.toContain('name="password"');expect(html).not.toContain('name="code"');expect(html).toContain('href="/admin/entrar"');
});
it('returns to administrator login and scopes retry links',()=>{
 const props={adminRecovery:true,token:'',tokenReady:true,busy:false,error:'',message:'',onSubmit:async()=>{}};
 expect(render(h(PasswordResetScreen,props))).toContain('href="/admin/recuperar"');
 expect(render(h(PasswordResetScreen,{...props,message:'Senha atualizada'}))).toContain('href="/admin/entrar"');
});
it.each(['request','confirm'])('allows only exact public %s endpoint and retains CSRF',action=>{
 const path='/admin/auth/password-recovery/'+action;
 expect(permittedPath(path)).toBe(true);expect(publicPath(path)).toBe(true);
 expect(permittedPath(path+'/anything')).toBe(false);expect(publicPath('/admin/users')).toBe(false);
 expect(sameOrigin(new Request('http://localhost:5173/api/backend'+path,{headers:{origin:'https://attacker.example'}}))).toBe(false);
});
