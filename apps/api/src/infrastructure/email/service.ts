import nodemailer from 'nodemailer';
import { renderEmail, renderLifecycleEmail } from './templates.js';
import { getEmailAssetAttachments } from './inline-assets.js';
import type { CareConfig } from '../../modules/care/config.js';

export type EmailProfessionalSpace={
  slug:string;
  spaceName:string;
  professionalName:string;
  registration:string|null;
  accentTheme:'SAGE'|'TEAL'|'BLUE'|'PLUM'|'TERRACOTTA'|'NEUTRAL';
  logoAvailable:boolean;
};

export interface EmailMessage {adminRecovery?:boolean|undefined;to:string;kind:'welcome'|'verify-email'|'invitation'|'reset-password'|'password-changed'|'confirm-email-change'|'email-change-requested'|'email-changed'|'account-closed'|'account-recovery'|'account-restored'|'account-restored-password-reset';token:string;invitationType?:'PATIENT'|'BETA'|undefined;senderName?:string|undefined;professionalSpace?:EmailProfessionalSpace|undefined;expiresAt?:string|undefined;recipientRole?:'PATIENT'|'PSYCHOLOGIST'|undefined}
export interface EmailDelivery { send(message:EmailMessage):Promise<void> }
export class SmtpEmailDelivery implements EmailDelivery {
  private readonly transport;
  constructor(private readonly config:CareConfig,private readonly rootDomain='acolira.com.br') {
    this.transport=nodemailer.createTransport({host:config.SMTP_HOST,port:config.SMTP_PORT,secure:config.SMTP_SECURE,requireTLS:config.deployed,
      ...(config.SMTP_USER ? {auth:{user:config.SMTP_USER,pass:config.SMTP_PASSWORD}} : {}),
      tls:{rejectUnauthorized:true,minVersion:'TLSv1.2'},logger:false,debug:false,connectionTimeout:5000,socketTimeout:10000,
      disableFileAccess:true,disableUrlAccess:true});
  }
  async send(message:EmailMessage):Promise<void> {
    if(message.kind==='welcome' && !message.recipientRole)throw new Error('Welcome role required');
    const rendered=message.kind==='welcome'
      ? renderLifecycleEmail({kind:'welcome',recipientRole:message.recipientRole!,actionPath:'/entrar'},this.config.PUBLIC_APP_ORIGIN)
      : renderEmail(message,this.config.PUBLIC_APP_ORIGIN,this.rootDomain);
    const attachments = await getEmailAssetAttachments(rendered.html);
    const result=await this.transport.sendMail({from:this.config.SMTP_FROM,to:message.to,...rendered, attachments});
    if(result.accepted.length!==1 || result.rejected.length>0) throw new Error('Email delivery failed');
  }
}
