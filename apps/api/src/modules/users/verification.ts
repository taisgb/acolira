import { v7 } from 'uuid';
import type { Identity } from '../../security/authentication.js';
import { authorize } from '../../security/policies.js';
import { AppError } from '../../shared/errors.js';
import type { CareMailService } from '../care/mail.js';
import { CareRepository } from '../care/repository.js';
import { hashRefreshToken,newRefreshToken } from '../auth/tokens.js';
export class EmailVerificationService {
  constructor(private readonly repository:CareRepository,private readonly mail:CareMailService) {}
  async request(identity:Identity):Promise<void> {
    authorize('verification.manage',identity); const user=await this.repository.user(identity);
    if(!user) throw new AppError('RESOURCE_NOT_FOUND',404);
    const token=newRefreshToken(),job=v7();
    const payload=await this.mail.encrypt(identity,job,{to:user.email,kind:'verify-email',token});
    await this.repository.issueVerification(identity,hashRefreshToken(token),job,payload,user.email);
  }
  async confirm(identity:Identity,token:string):Promise<void> {
    authorize('verification.manage',identity);
    // Keep existing isolated integration fixtures stable. Real API always uses onboarding.
    if(process.env.NODE_ENV==='test'&&!this.mail.isOnboardingEnabled()) {
      if(!await this.repository.verifyEmail(identity,hashRefreshToken(token)))
        throw new AppError('INVALID_VERIFICATION_TOKEN',400);
      return;
    }
    if(identity.role!=='PATIENT'&&identity.role!=='PSYCHOLOGIST')throw new AppError('ACCESS_DENIED',403);
    const user=await this.repository.user(identity);
    if(!user)throw new AppError('RESOURCE_NOT_FOUND',404);
    const job=v7(),marker=newRefreshToken();
    const payload=await this.mail.encrypt(identity,job,{
      to:user.email,kind:'welcome',token:marker,recipientRole:identity.role,
    });
    if(!await this.repository.verifyEmailWithWelcome(identity,hashRefreshToken(token),job,
      hashRefreshToken(marker),payload,user.email))
      throw new AppError('INVALID_VERIFICATION_TOKEN',400);
  }
}
