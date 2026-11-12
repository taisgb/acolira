import { v7 } from 'uuid';
import type { Identity } from '../../security/authentication.js';
import { authorize } from '../../security/policies.js';
import { AppError } from '../../shared/errors.js';
import type { CareMailService } from '../care/mail.js';
import { hashRefreshToken,newRefreshToken } from '../auth/tokens.js';
import { CareRepository,outcome } from '../care/repository.js';
import type { Page, InvitationQuery, InvitationCreate } from '../care/contracts.js';
import { parseInvitationCreate } from './validation.js';
import { EntitlementService } from '../entitlements/service.js';

export class InvitationService {
  constructor(private readonly repository:CareRepository,private readonly mail:CareMailService,private readonly entitlements:EntitlementService) {}
  inspect(token:string){return this.repository.inspectInvitation(hashRefreshToken(token));}
  async redeem(identity:Identity,token:string){authorize('relationship.manage',identity);return {id:outcome(await this.repository.redeemInvitation(identity,hashRefreshToken(token),v7()))};}
  async createBeta(identity:Identity,email:string){authorize('admin.manage',identity);const token=newRefreshToken(),job=v7();const payload=await this.mail.encrypt(identity,job,{to:email,kind:'invitation',token,invitationType:'BETA',expiresAt:new Date(Date.now()+86400000).toISOString()});return {id:outcome(await this.repository.createBetaInvitation(identity,v7(),email,hashRefreshToken(token),job,payload))};}
  async create(identity:Identity,email:string,names:Pick<InvitationCreate,'firstName'|'lastName'>={}) {
    authorize('invitation.manage',identity);
    const parsed=parseInvitationCreate({email,...names});
    email=parsed.email;
    const recipientName=parsed.firstName&&parsed.lastName?`${parsed.firstName} ${parsed.lastName}`:null;
    if(!(await this.repository.user(identity))?.email_verified_at) throw new AppError('EMAIL_NOT_VERIFIED',403);
    await this.entitlements.requireAccess(identity);
    const token=newRefreshToken(),job=v7();
    const [user,professionalSpace]=await Promise.all([
      this.repository.user(identity),
      this.repository.invitationProfessionalSpace(identity),
    ]);
    const payload=await this.mail.encrypt(identity,job,{to:email,kind:'invitation',token,invitationType:'PATIENT',senderName:user?.display_name,professionalSpace:professionalSpace??undefined,expiresAt:new Date(Date.now()+86400000).toISOString()});
    const id=outcome(await this.repository.createInvitation(identity,v7(),email,hashRefreshToken(token),job,payload,recipientName));
    return {id};
  }
  async accept(identity:Identity,token:string) {authorize('invitation.accept',identity);return {id:outcome(await this.repository.acceptInvitation(identity,hashRefreshToken(token),v7()))};}
  async cancel(identity:Identity,id:string) {authorize('invitation.manage',identity);if(!await this.repository.cancelInvitation(identity,id)) throw new AppError('RESOURCE_NOT_FOUND',404);}
  async list(identity:Identity,page:Page & Partial<InvitationQuery>) {authorize('invitation.manage',identity);return (await this.repository.invitations(identity,page)).map(r=>({id:r.id,email:r.email,recipientName:r.recipient_name??null,status:r.status,updatedAt:r.updated_at.toISOString(),patientId:r.patient_id,expiresAt:r.expires_at.toISOString(),createdAt:r.created_at.toISOString()}));}
}

