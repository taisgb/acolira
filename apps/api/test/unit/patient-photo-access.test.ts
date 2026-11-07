import { expect, it, vi } from 'vitest';
import { AccountService } from '../../src/modules/account/service.js';
import type pg from 'pg';
import type { AuthService } from '../../src/modules/auth/service.js';
import type { CryptoService } from '../../src/infrastructure/crypto/service.js';
import type { EmailDelivery } from '../../src/infrastructure/email/service.js';
const id='01996c00-0000-7000-8000-000000000001';
const patient={userId:id,role:'PATIENT' as const};
const professional={userId:id,role:'PSYCHOLOGIST' as const};
const admin={userId:id,role:'ADMIN' as const};
function fixture(){
 const connect=vi.fn();
 const pool={connect} as unknown as pg.Pool;
 return {connect,service:new AccountService(pool,{} as AuthService,{} as CryptoService,{} as EmailDelivery)};
}
it('blocks professional and admin uploads before database access',async()=>{
 const {connect,service}=fixture();
 for(const role of [professional,admin]){
  await expect(service.putPatientPhoto(role,Buffer.alloc(32))).rejects.toMatchObject({code:'ACCESS_DENIED',statusCode:403});
  await expect(service.clearPatientPhoto(role)).rejects.toMatchObject({code:'ACCESS_DENIED',statusCode:403});
 }
 expect(connect).not.toHaveBeenCalled();
});
it('blocks admin photo access and patient list enumeration',async()=>{
 const {connect,service}=fixture();
 await expect(service.readPatientPhoto(admin,id)).rejects.toMatchObject({code:'ACCESS_DENIED',statusCode:403});
 await expect(service.linkedPatientPhotoIds(patient)).rejects.toMatchObject({code:'ACCESS_DENIED',statusCode:403});
 expect(connect).not.toHaveBeenCalled();
});
it('rejects malformed or oversized photos before accessing storage',async()=>{
 const {connect,service}=fixture();
 for(const bytes of [Buffer.from('fake image'),Buffer.alloc(5242881)]){
  await expect(service.putPatientPhoto(patient,bytes)).rejects.toMatchObject({code:'INVALID_IMAGE',statusCode:400});
 }
 expect(connect).not.toHaveBeenCalled();
});
