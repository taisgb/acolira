import { z } from 'zod';
import type { Identity } from '../../security/authentication.js';
import { authorize } from '../../security/policies.js';
import { AppError } from '../../shared/errors.js';
import type { EntitlementService } from '../entitlements/service.js';
import type { BillingRepository } from '../billing/repository.js';

export type ProfessionalSpaceRepository = Pick<BillingRepository, 'slug' | 'slugAvailable' | 'professionalSpace' | 'setProfessionalSpace' | 'setProfessionalLogo' | 'clearProfessionalLogo' | 'professionalLogo' | 'patientProfessionalSpace' | 'patientProfessionalSpaceBySlug' | 'patientProfessionalLogo' | 'publicProfessionalSpace' | 'publicProfessionalLogo' | 'setSlug' | 'clearSlug'>;
/** Identity/branding rules have no payment provider dependency. */
export class ProfessionalSpaceService {
 constructor(private readonly repository: ProfessionalSpaceRepository, private readonly entitlements: Pick<EntitlementService, 'hasFeature'>, private readonly rootDomain = 'acolira.com.br') {}
private hostname(slug:string|null|undefined) {return slug?`${slug}.${this.rootDomain}`:null;}
async slug(identity:Identity) {authorize('billing.manage',identity);const row=await this.repository.slug(identity);return row?{...row,hostname:this.hostname(row.slug)!,enabled:row.status==='ACTIVE'&&await this.entitlements.hasFeature(identity,'PROFESSIONAL_SPACE')}:null;}
async slugAvailability(identity:Identity,slug:string) {authorize('billing.manage',identity);if(!await this.entitlements.hasFeature(identity,'PROFESSIONAL_SPACE'))throw new AppError('FEATURE_NOT_AVAILABLE',403);return {available:await this.repository.slugAvailable(identity,slug)};}
async professionalSpace(identity:Identity) {
    authorize('billing.manage',identity);
    const row=await this.repository.professionalSpace(identity);
    const enabled=await this.entitlements.hasFeature(identity,'PROFESSIONAL_SPACE');
    const customColorEnabled=enabled&&Boolean(await this.entitlements.hasFeature(identity,'CUSTOM_SPACE_COLOR'));
    if(!row)return {spaceName:null,welcomeMessage:null,accentTheme:'SAGE' as const,accentHex:null,customColorEnabled,logoAvailable:false,slug:null,hostname:null,enabled,active:false,publicBio:null,guidance:null,registration:null,showCrp:false,showBio:false,siteUrl:null,schedulingUrl:null,whatsappUrl:null,instagramUrl:null};
    return {spaceName:row.space_name,welcomeMessage:row.welcome_message,accentTheme:row.accent_theme,accentHex:row.accent_hex,customColorEnabled,logoAvailable:row.logo_available,slug:row.slug,hostname:row.slug&&row.slug_status==='ACTIVE'?this.hostname(row.slug):null,enabled,active:row.space_enabled,publicBio:row.public_bio,guidance:row.patient_guidance,registration:row.professional_registration,showCrp:row.show_crp,showBio:row.show_bio,siteUrl:row.site_url,schedulingUrl:row.scheduling_url,whatsappUrl:row.whatsapp_url,instagramUrl:row.instagram_url};
  }
async setProfessionalSpace(identity:Identity,input:{spaceName:string|null;welcomeMessage:string|null;accentTheme:string;accentHex?:string|null|undefined;active:boolean;publicBio:string|null;guidance:string|null;registration:string|null;showCrp:boolean;showBio:boolean;siteUrl:string|null;schedulingUrl:string|null;whatsappUrl:string|null;instagramUrl:string|null}) {
    authorize('billing.manage',identity);
    if(input.accentHex!==undefined&&!await this.entitlements.hasFeature(identity,'CUSTOM_SPACE_COLOR'))throw new AppError('FEATURE_NOT_AVAILABLE',403);
    if(!await this.repository.setProfessionalSpace(identity,input))throw new AppError('FEATURE_NOT_AVAILABLE',403);
    return this.professionalSpace(identity);
  }
private assertLogo(bytes:Buffer,contentType:string) {
    if(bytes.length<32||bytes.length>524288)throw new AppError('INVALID_IMAGE',400);
    const png=contentType==='image/png'&&bytes.subarray(0,8).equals(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]));
    const jpeg=contentType==='image/jpeg'&&bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff;
    const webp=contentType==='image/webp'&&bytes.subarray(0,4).toString('ascii')==='RIFF'&&bytes.subarray(8,12).toString('ascii')==='WEBP';
    if(!png&&!jpeg&&!webp)throw new AppError('INVALID_IMAGE',400);
  }
async setProfessionalLogo(identity:Identity,bytes:Buffer,contentType:string) {
    authorize('billing.manage',identity);this.assertLogo(bytes,contentType);
    if(!await this.repository.setProfessionalLogo(identity,bytes,contentType))throw new AppError('FEATURE_NOT_AVAILABLE',403);
    return this.professionalSpace(identity);
  }
async clearProfessionalLogo(identity:Identity) {authorize('billing.manage',identity);if(!await this.repository.clearProfessionalLogo(identity))throw new AppError('FEATURE_NOT_AVAILABLE',403);return this.professionalSpace(identity);}
async professionalLogo(identity:Identity) {authorize('billing.manage',identity);const row=await this.repository.professionalLogo(identity);if(!row)throw new AppError('RESOURCE_NOT_FOUND',404);return row;}
private patientView(row:Awaited<ReturnType<BillingRepository['patientProfessionalSpace']>>) {return row?{professionalName:row.professionalName,spaceName:row.spaceName,welcomeMessage:row.welcomeMessage,guidance:row.guidance,accentTheme:row.accentTheme,accentHex:row.accentHex??null,logoAvailable:row.logoAvailable,hostname:this.hostname(row.slug)}:null;}
async patientProfessionalSpace(identity:Identity) {authorize('profile.read',identity);if(identity.role!=='PATIENT')throw new AppError('ACCESS_DENIED',403);return this.patientView(await this.repository.patientProfessionalSpace(identity));}
async patientProfessionalSpaceBySlug(identity:Identity,slug:string) {authorize('profile.read',identity);if(identity.role!=='PATIENT')throw new AppError('ACCESS_DENIED',403);return this.patientView(await this.repository.patientProfessionalSpaceBySlug(identity,slug));}
async patientProfessionalLogo(identity:Identity) {authorize('profile.read',identity);if(identity.role!=='PATIENT')throw new AppError('ACCESS_DENIED',403);const row=await this.repository.patientProfessionalLogo(identity);if(!row)throw new AppError('RESOURCE_NOT_FOUND',404);return row;}
async publicProfessionalSpace(slug:string) {const row=await this.repository.publicProfessionalSpace(slug);return row?{professionalName:row.professionalName,spaceName:row.spaceName,welcomeMessage:row.welcomeMessage,publicBio:row.publicBio,registration:row.registration,accentTheme:row.accentTheme,accentHex:row.accentHex??null,logoAvailable:row.logoAvailable,hostname:this.hostname(row.slug)!,siteUrl:row.siteUrl,schedulingUrl:row.schedulingUrl,whatsappUrl:row.whatsappUrl,instagramUrl:row.instagramUrl}:null;}
async publicProfessionalLogo(slug:string) {const row=await this.repository.publicProfessionalLogo(slug);if(!row)throw new AppError('RESOURCE_NOT_FOUND',404);return row;}
async setSlug(identity:Identity,slug:string) {
    authorize('billing.manage',identity);
    try {if(!await this.repository.setSlug(identity,slug))throw new AppError('FEATURE_NOT_AVAILABLE',403);}
    catch(error) {if(z.object({code:z.literal('23505')}).safeParse(error).success)throw new AppError('SLUG_UNAVAILABLE',409);throw error;}
    return this.slug(identity);
  }
async clearSlug(identity:Identity) {authorize('billing.manage',identity);if(!await this.repository.clearSlug(identity))throw new AppError('ACCESS_DENIED',403);return null;}
}
