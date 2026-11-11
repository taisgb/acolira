import { expect, it, vi } from 'vitest';
import { AccountService } from '../../src/modules/account/service.js';
import type pg from 'pg';
import type { AuthService } from '../../src/modules/auth/service.js';
import type { CryptoService } from '../../src/infrastructure/crypto/service.js';
import type { EmailDelivery } from '../../src/infrastructure/email/service.js';

const id='01996c00-0000-7000-8000-000000000001';
const patient={userId:id,role:'PATIENT' as const};
const admin={userId:id,role:'ADMIN' as const};
const professional={userId:id,role:'PSYCHOLOGIST' as const};
function fixture(){
 const connect=vi.fn();
 const pool={connect} as unknown as pg.Pool;
 return {connect,service:new AccountService(pool,{} as AuthService,{} as CryptoService,{} as EmailDelivery)};
}
it('blocks patients and administrators from private professional photo endpoints before database access',async()=>{
 const {connect,service}=fixture();
 for(const actor of [patient,admin]){
  await expect(service.putProfessionalPhoto(actor,Buffer.alloc(64))).rejects.toMatchObject({code:'ACCESS_DENIED',statusCode:403});
  await expect(service.clearProfessionalPhoto(actor)).rejects.toMatchObject({code:'ACCESS_DENIED',statusCode:403});
  await expect(service.professionalPhotoStatus(actor)).rejects.toMatchObject({code:'ACCESS_DENIED',statusCode:403});
  await expect(service.readProfessionalPhoto(actor)).rejects.toMatchObject({code:'ACCESS_DENIED',statusCode:403});
 }
 expect(connect).not.toHaveBeenCalled();
});
it('rejects undersized and oversized photos before database access',async()=>{
 const {connect,service}=fixture();
 for(const bytes of [Buffer.from('bad'),Buffer.alloc(5242881)]){
  await expect(service.putProfessionalPhoto(professional,bytes)).rejects.toMatchObject({code:'INVALID_IMAGE',statusCode:400});
 }
 expect(connect).not.toHaveBeenCalled();
});
