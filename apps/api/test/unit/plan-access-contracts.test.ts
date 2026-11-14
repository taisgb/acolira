import { describe,expect,it } from 'vitest';
import { clearPatientLimitBody,createPlanGrantBody,justificationSchema,planAccessView,setPatientLimitBody } from '../../src/modules/admin/plan-access-contracts.js';
import { grantPermissionSchema } from '../../src/modules/admin/permissions.js';

const planId='01996c00-0000-7000-8000-000000000103';
const base={planId,reasonCode:'COURTESY',justification:'Acordo comercial aprovado pela diretoria'};
describe('contratos de acesso e plano (administracao)',()=>{
 it('justificativa: 10 a 300 caracteres, sem e-mail, documento, telefone nem controle',()=>{
  expect(justificationSchema.safeParse('Acordo comercial aprovado').success).toBe(true);
  for(const bad of ['curta','x'.repeat(301),'Contato a@b.co para acerto','Telefone 11987654321 informado','CPF 123.456.789-09 informado','Texto com\u0007controle invalido','           '])expect(justificationSchema.safeParse(bad).success,bad).toBe(false);
 });
 it('concessao: campos estritos, motivo predefinido e periodo coerente',()=>{
  expect(createPlanGrantBody.safeParse(base).success).toBe(true);
  expect(createPlanGrantBody.safeParse({...base,startsAt:'2026-01-01T00:00:00Z',endsAt:'2026-01-31T00:00:00Z'}).success).toBe(true);
  expect(createPlanGrantBody.safeParse({...base,startsAt:'2026-02-01T00:00:00Z',endsAt:'2026-01-31T00:00:00Z'}).success).toBe(false);
  expect(createPlanGrantBody.safeParse({...base,reasonCode:'QUALQUER'}).success).toBe(false);
  expect(createPlanGrantBody.safeParse({...base,extra:true}).success).toBe(false);
  expect(createPlanGrantBody.safeParse({...base,justification:undefined}).success).toBe(false);
 });
 it('limite individual: inteiro de 1 a 1000',()=>{
  const ok={reasonCode:'SUPPORT',justification:'Limite combinado com a profissional'};
  for(const limit of [1,60,1000])expect(setPatientLimitBody.safeParse({limit,...ok}).success).toBe(true);
  for(const limit of [0,-1,1001,1.5,'5',null])expect(setPatientLimitBody.safeParse({limit,...ok}).success).toBe(false);
  expect(clearPatientLimitBody.safeParse(ok).success).toBe(true);expect(clearPatientLimitBody.safeParse({}).success).toBe(false);
 });
 it('leitura nao admite campos alem do contrato (sem dado clinico)',()=>{
  expect(planAccessView.safeParse({psychologist:{id:planId,displayName:'x',status:'ACTIVE',emailVerified:true,clinicalNotes:'x'}}).success).toBe(false);
 });
 it('script de permissao: somente PLAN_GRANTS, conceder ou revogar, referencia opcional sem dado pessoal',()=>{
  expect(grantPermissionSchema.safeParse({email:'Admin@Example.com',permission:'PLAN_GRANTS',action:'grant'}).data?.email).toBe('admin@example.com');
  expect(grantPermissionSchema.safeParse({email:'a@example.com',permission:'PLAN_GRANTS',action:'revoke',reference:'CTRL-2026-001'}).success).toBe(true);
  for(const bad of [{permission:'ADMIN'},{action:'delete'},{reference:'a'},{reference:'x@y.com'},{extra:1}])expect(grantPermissionSchema.safeParse({email:'a@example.com',permission:'PLAN_GRANTS',action:'grant',...bad}).success,JSON.stringify(bad)).toBe(false);
 });
});
