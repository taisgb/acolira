import { v7 } from 'uuid';
import type { Identity } from '../../security/authentication.js';
import { authorize } from '../../security/policies.js';
import { AppError } from '../../shared/errors.js';
import { CareRepository } from '../care/repository.js';
import type { HistoryScope,Page } from '../care/contracts.js';
import { EntitlementService } from '../entitlements/service.js';
export class RelationshipService {
  constructor(private readonly repository:CareRepository,private readonly entitlements:EntitlementService) {}
  async list(identity:Identity,page:Page,id:string|null=null) {
    authorize('relationship.manage',identity);
    return (await this.repository.relationships(identity,page,id)).map(r=>({id:r.id,psychologistId:r.psychologist_id,patientId:r.patient_id,status:r.status,startedAt:r.started_at.toISOString(),endedAt:r.ended_at?.toISOString()??null,historyAccessFrom:r.history_access_from.toISOString()}));
  }
  async get(identity:Identity,id:string) {const row=(await this.list(identity,{limit:1,offset:0},id))[0];if(!row) throw new AppError('RESOURCE_NOT_FOUND',404);return row;}
  async end(identity:Identity,id:string) {authorize('relationship.manage',identity);if(!await this.repository.endRelationship(identity,id)) throw new AppError('RESOURCE_NOT_FOUND',404);}
  async setConsent(identity:Identity,id:string,scope:HistoryScope) {authorize('consent.manage',identity);if(!await this.repository.consent(identity,id,v7(),scope)) throw new AppError('RESOURCE_NOT_FOUND',404);return this.get(identity,id);}
  async consents(identity:Identity,page:Page) {authorize('consent.manage',identity);return (await this.repository.consents(identity,page)).map(r=>({id:r.id,relationshipId:r.relationship_id,scope:r.scope,historyAccessFrom:r.history_access_from.toISOString(),createdAt:r.created_at.toISOString(),revokedAt:r.revoked_at?.toISOString()??null}));}
  async patients(identity:Identity,page:Page) {await this.entitlements.requireAccess(identity);return (await this.repository.patients(identity,page)).map(r=>({id:r.id,displayName:r.display_name,relationshipId:r.relationship_id}));}
}

