import { v7 } from 'uuid';
import type { Mutation } from '../../shared/sync.js';
import type { Identity } from '../../security/authentication.js';
import { authorize } from '../../security/policies.js';
import { AppError } from '../../shared/errors.js';
import type { CryptoService } from '../../infrastructure/crypto/service.js';
import { RecordRepository,type RecordRow,type SharedRecordPage,type OwnRecordFilters } from './repository.js';
import { contextTags } from '../care/contracts.js';
import type { RecordCreate,RecordUpdate } from '../care/contracts.js';
import { EntitlementService } from '../entitlements/service.js';
export class EmotionalRecordService {
  constructor(private readonly repository:RecordRepository,private readonly crypto:CryptoService,private readonly entitlements:EntitlementService) {}
  private binding(patientId:string,id:string) {return {resource:'emotional-record' as const,patientId,id};}
  private async view(row:RecordRow,own=true) {return {contextTags:contextTags.parse(own||row.context_analysis_allowed?row.context_tags:[]),contextAnalysisAllowed:row.context_analysis_allowed,id:row.id,patientId:row.patient_id,emotionId:row.emotion_id,emotionVariantId:row.emotion_variant_id,intensity:row.intensity,occurredAt:row.occurred_at.toISOString(),context:row.context_encrypted===null?null:await this.crypto.decrypt(row.context_encrypted,this.binding(row.patient_id,row.id)),clientGeneratedId:row.client_generated_id,version:row.version,createdAt:row.created_at.toISOString(),updatedAt:row.updated_at.toISOString()};}
  private async views(rows:RecordRow[],own=true) {const result=[];for(let i=0;i<rows.length;i+=8) result.push(...await Promise.all(rows.slice(i,i+8).map(r=>this.view(r,own))));return result;}
  async create(identity:Identity,input:RecordCreate) {
    authorize('records.own',identity);
    if(Date.parse(input.occurredAt)>Date.now()+300000 || Date.parse(input.occurredAt)<Date.parse('0001-01-01T00:00:00Z')) throw new AppError('VALIDATION_ERROR',400);
    const id=v7();const encrypted=input.context==null?null:await this.crypto.encrypt(input.context,this.binding(identity.userId,id));
    return this.view(await this.repository.create(identity,id,input,encrypted,this.crypto));
  }
  async list(identity:Identity,page:OwnRecordFilters) {authorize('records.own',identity);return this.views(await this.repository.own(identity,page));}
  async get(identity:Identity,id:string) {authorize('records.own',identity);const row=(await this.repository.own(identity,{limit:1,offset:0},id))[0];if(!row)throw new AppError('RESOURCE_NOT_FOUND',404);return this.view(row);}
  async shared(identity:Identity,patientId:string,page:SharedRecordPage,id:string|null=null) {await this.entitlements.requireAccess(identity);const rows=await this.repository.shared(identity,patientId,page,id);if(id && !rows.length)throw new AppError('RESOURCE_NOT_FOUND',404);return this.views(rows,false);}
  async update(identity:Identity,id:string,input:RecordUpdate) {
    authorize('records.own',identity);
    const encrypted=input.context==null?null:await this.crypto.encrypt(input.context,this.binding(identity.userId,id));
    const row=await this.repository.update(identity,id,input,encrypted,this.crypto);if(!row)throw new AppError('RESOURCE_NOT_FOUND',404);return this.view(row);
  }
  async remove(identity:Identity,id:string,input:Mutation={}) {authorize('records.own',identity);if(!await this.repository.remove(identity,id,input,this.crypto))throw new AppError('RESOURCE_NOT_FOUND',404);}
}

