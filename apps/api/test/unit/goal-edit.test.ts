import { beforeEach, describe, expect, it, vi } from 'vitest';
import type pg from 'pg';
import type { CryptoService } from '../../src/infrastructure/crypto/service.js';
import { GoalService } from '../../src/modules/goals/service.js';
const query=vi.fn(),encrypt=vi.fn();
const pool={connect:async()=>({query,release:vi.fn()})} as unknown as pg.Pool;
const crypto={encrypt} as unknown as CryptoService;
const actor={userId:'01996c00-0000-7000-8000-000000000111',role:'PSYCHOLOGIST' as const};
const patientId='01996c00-0000-7000-8000-000000000222',id='01996c00-0000-7000-8000-000000000333';
const fields={title:'Pausas',measurement:'Perceber pausas',unit:'',baseline:null,target:null,trackingType:'QUALITATIVE' as const};
const current={...fields,id,patientId,psychologistId:actor.userId,status:'PROPOSED' as const,version:1,createdAt:'2026-01-01T00:00:00.000Z',acceptedAt:null,observations:[]};
let service:GoalService;
beforeEach(()=>{vi.clearAllMocks();query.mockResolvedValue({rows:[{result:true}]});encrypt.mockResolvedValue({ciphertext:'encrypted'});service=new GoalService(pool,crypto);vi.spyOn(service,'getById').mockResolvedValue(current);});
describe('edição de metas',()=>{
 it('salva a definição criptografada com versão esperada e paciente autorizado',async()=>{
  await service.update(actor,patientId,id,{...fields,title:'Pausas diárias',expectedVersion:1});
  expect(encrypt).toHaveBeenCalledWith(JSON.stringify({...fields,title:'Pausas diárias'}),{resource:'care-goal',patientId,id});
  expect(query).toHaveBeenCalledWith('SELECT care_api.update_care_goal($1,$2,$3,$4) AS result',[id,patientId,1,{ciphertext:'encrypted'}]);
 });
 it('recusa versões antigas sem gravar',async()=>{
  await expect(service.update(actor,patientId,id,{...fields,expectedVersion:2})).rejects.toMatchObject({code:'VERSION_CONFLICT'});
  expect(encrypt).not.toHaveBeenCalled();
 });
 it('recusa edição por paciente',async()=>{
  await expect(service.update({...actor,role:'PATIENT'},patientId,id,{...fields,expectedVersion:1})).rejects.toMatchObject({code:'ACCESS_DENIED'});
  expect(encrypt).not.toHaveBeenCalled();
 });
 it('preserva o objetivo de metas já aceitas',async()=>{
  vi.mocked(service.getById).mockResolvedValue({...current,status:'ACTIVE'});
  await expect(service.update(actor,patientId,id,{...fields,measurement:'Objetivo diferente',expectedVersion:1})).rejects.toMatchObject({code:'VALIDATION_ERROR'});
  expect(encrypt).not.toHaveBeenCalled();
 });
 it('permite ajustar orientações de meta ativa sem alterar acompanhamento',async()=>{
  vi.mocked(service.getById).mockResolvedValue({...current,status:'ACTIVE'});
  await service.update(actor,patientId,id,{...fields,guidance:'Reserve um momento tranquilo.',expectedVersion:1});
  expect(encrypt).toHaveBeenCalledTimes(1);
 });
 it('recusa metas encerradas',async()=>{
  vi.mocked(service.getById).mockResolvedValue({...current,status:'COMPLETED'});
  await expect(service.update(actor,patientId,id,{...fields,expectedVersion:1})).rejects.toMatchObject({code:'RESOURCE_NOT_FOUND'});
 });
 it('propaga conflitos detectados na transação após a leitura',async()=>{
  query.mockImplementation(async(sql:string)=>{if(sql.includes('update_care_goal'))throw {code:'40001'};return {rows:[]};});
  await expect(service.update(actor,patientId,id,{...fields,expectedVersion:1})).rejects.toMatchObject({code:'VERSION_CONFLICT'});
 });
});
