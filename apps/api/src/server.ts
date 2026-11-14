import {ProfessionalNotificationService} from './modules/notifications/service.js';
import { loadPushConfig } from './modules/notifications/config.js';
import { ExpoPushProvider } from './modules/notifications/provider.js';
import { PushWorker } from './modules/notifications/worker.js';
import { startPollingWorker } from './infrastructure/jobs/loop.js';
import { DatabaseSecurityTimeoutError } from './infrastructure/database/security-check.js';
import { GoalService } from './modules/goals/service.js';
import {StorageCleanupWorker} from './infrastructure/storage/cleanup.js';
import {WorkerMonitor,registerMonitoredWorkers,cycleOutcome} from './infrastructure/jobs/heartbeat.js';
import {AccountService} from './modules/account/service.js';
import { BillingRecoveryWorker } from './modules/billing/worker.js';
import { ToolRepository } from './modules/tools/repository.js';
import { ToolService } from './modules/tools/service.js';
import { ReportService } from './modules/reports/service.js';
import { AdminService } from './modules/admin/service.js';
import { AnalyticsRepository } from './modules/analytics/repository.js';
import { AnalyticsService } from './modules/analytics/service.js';
import { PasswordRecoveryService } from './modules/password-recovery/service.js';
import { AccountRecoveryService } from './modules/account-recovery/service.js';
import { loadConfig } from './config/env.js';
import { createPool } from './infrastructure/database/pool.js';
import { assertDatabaseSecurity } from './infrastructure/database/security.js';
import { assertActivityTimeZoneMatchesDatabase,ActivityTimeZoneMismatchError } from './infrastructure/database/activity-time-zone.js';
import { buildApp } from './app.js';
import { loadAuthConfig } from './modules/auth/config.js';
import { AuthService } from './modules/auth/service.js';
import { KMSClient } from '@aws-sdk/client-kms';
import { loadCareConfig } from './modules/care/config.js';
import { createCareServices } from './modules/care/services.js';
import { CryptoService } from './infrastructure/crypto/service.js';
import { LocalKeyProvider,AwsKmsKeyProvider } from './infrastructure/crypto/providers.js';
import { SmtpEmailDelivery } from './infrastructure/email/service.js';
import { loadBillingConfig } from './modules/billing/config.js';
import { BillingRepository } from './modules/billing/repository.js';
import { BillingService } from './modules/billing/service.js';
import { MercadoPagoPaymentProvider } from './infrastructure/payments/mercadopago.js';
import { S3Client } from '@aws-sdk/client-s3';
import { loadStorageConfig,S3PrivateStorage } from './infrastructure/storage/service.js';
import { R2PrivateStorage } from './infrastructure/storage/r2.js';
import {EncryptedAudioStorage,loadAudioEncryptionConfig} from './infrastructure/storage/encrypted-audio.js';
import {loadAudioEncodingConfig,assertAudioEncoderReady} from './infrastructure/storage/transcode.js';
import { SessionItemService } from './modules/session-items/service.js';
import { PushDeviceService } from './modules/push-devices/service.js';
import { FeedbackService } from './modules/feedback/service.js';

let startupStage = 'configuration';

async function main() {
  const config = loadConfig();
  const pushConfig = loadPushConfig();
  const authConfig = loadAuthConfig();
  const careConfig=loadCareConfig();
  const billingConfig=loadBillingConfig();
  const storageConfig=loadStorageConfig();
  const audioEncoding=loadAudioEncodingConfig();
  const audioEncryption=loadAudioEncryptionConfig();
  const pool = createPool(config);
  try {
    startupStage = 'database-security';
    await assertDatabaseSecurity(pool);
    startupStage = 'activity-time-zone';
    await assertActivityTimeZoneMatchesDatabase(pool, config.ACTIVITY_TIME_ZONE);
    startupStage = 'auth-services';
    const auth = await AuthService.create(pool,authConfig);
    const kms=careConfig.CRYPTO_PROVIDER==='aws-kms'?new KMSClient({region:careConfig.AWS_REGION,maxAttempts:2,requestHandler:{connectionTimeout:2000,requestTimeout:5000}}):null;
    const provider=kms?new AwsKmsKeyProvider(kms,careConfig.CRYPTO_KEY_ID,new Set(careConfig.allowedKeys)):new LocalKeyProvider(new Map(Object.entries(careConfig.localKeys).map(([id,key])=>[id,Buffer.from(key,'base64')])),careConfig.CRYPTO_KEY_ID);
    const crypto=new CryptoService(provider);
    startupStage = 'admin-services';
    const admin=await AdminService.create(pool,crypto,authConfig);
    const email=new SmtpEmailDelivery(careConfig,config.PUBLIC_ROOT_DOMAIN);
    const care=createCareServices(pool,config,crypto,email);
    auth.useRegistrationMail(care.mail);
    const account=new AccountService(pool,auth,crypto,email,config.ACTIVITY_TIME_ZONE);
    startupStage = 'recovery-services';
    const recovery=await PasswordRecoveryService.create(pool,crypto,email);
    const accountRecovery=await AccountRecoveryService.create(pool,crypto);
    const tools=new ToolService(new ToolRepository(pool),crypto,care.entitlements);
    const goals=new GoalService(pool,crypto,config.ACTIVITY_TIME_ZONE);
    const reports=new ReportService(new AnalyticsRepository(pool,config.ACTIVITY_TIME_ZONE),care.entitlements,goals);
    const analytics=new AnalyticsService(new AnalyticsRepository(pool,config.ACTIVITY_TIME_ZONE),care.entitlements);
    const storageProvider=storageConfig.STORAGE_PROVIDER;
    const s3=storageProvider==='disabled'?null:new S3Client(storageProvider==='r2'?{region:'auto',endpoint:`https://${storageConfig.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,credentials:{accessKeyId:storageConfig.R2_ACCESS_KEY_ID,secretAccessKey:storageConfig.R2_SECRET_ACCESS_KEY},forcePathStyle:true,maxAttempts:2,requestHandler:{connectionTimeout:2000,requestTimeout:8000}}:{region:storageConfig.S3_REGION,...(storageConfig.S3_ENDPOINT?{endpoint:storageConfig.S3_ENDPOINT}:{}),forcePathStyle:storageConfig.S3_FORCE_PATH_STYLE==='true',maxAttempts:2,requestHandler:{connectionTimeout:2000,requestTimeout:8000}});
    const rawStorage=s3?(storageProvider==='r2'?new R2PrivateStorage(s3,storageConfig.R2_BUCKET,storageConfig.R2_CLEANUP_ACK==='true'):new S3PrivateStorage(s3,storageConfig.S3_BUCKET)):null;
    const storage=rawStorage&&audioEncryption.mode==='required'
      ?new EncryptedAudioStorage(rawStorage,provider,audioEncryption.allowLegacyPlaintext)
      :rawStorage;
    startupStage = 'audio-encryption-readiness';
    if(storage instanceof EncryptedAudioStorage)await storage.assertReady();
    startupStage = 'storage-security';
    await storage?.assertPrivate();
    if(storageConfig.STORAGE_CLEANUP_ENABLED)await storage?.assertUnversioned();
    startupStage = 'audio-encoder-readiness';
    await assertAudioEncoderReady(audioEncoding);
    const sessionItems=new SessionItemService(pool,crypto,storage,audioEncoding);
    const pushDevices=new PushDeviceService(pool,crypto,pushConfig.enabled,pushConfig.professionalEnabled);
    const notifications=new ProfessionalNotificationService(pool);
    const pushWorker=pushConfig.enabled?new PushWorker(pool,crypto,new ExpoPushProvider(pushConfig.accessToken)):null;
    if(pushWorker){startupStage='push-readiness';await pushWorker.assertReady();}
    const professionalPushWorker=pushConfig.professionalEnabled?new PushWorker(pool,crypto,new ExpoPushProvider(pushConfig.accessToken),'PSYCHOLOGIST'):null;
    if(professionalPushWorker){startupStage='professional-push-readiness';await professionalPushWorker.assertReady();}
    const feedback=new FeedbackService(pool,crypto);
    const paymentProvider=billingConfig.BILLING_PROVIDER==='mercadopago'?new MercadoPagoPaymentProvider(billingConfig):null;
    const billing=new BillingService(new BillingRepository(pool),care.entitlements,paymentProvider,config.PUBLIC_ROOT_DOMAIN);
    const app = await buildApp(config, { auth, account, recovery, accountRecovery, admin, analytics, reports, tools, care, billing,sessionItems,pushDevices,notifications,feedback,goals, checkDatabase: async () => {await assertDatabaseSecurity(pool);await assertActivityTimeZoneMatchesDatabase(pool,config.ACTIVITY_TIME_ZONE);await storage?.assertPrivate();} });
    for(const deliveryWorker of [pushWorker,professionalPushWorker]){
      if(!deliveryWorker)continue;
      let stopPush:(()=>Promise<void>)|undefined;
      app.addHook('onListen',async()=>{stopPush=startPollingWorker(async()=>{const result=await deliveryWorker.runOne();if(result==='RETRY'||result==='REVIEW')app.log.warn({code:'PUSH_DELIVERY_REQUIRES_ATTENTION',outcome:result},'push delivery deferred');},5000,()=>app.log.warn({code:'PUSH_DELIVERY_FAILED'},'push delivery unavailable'));});
      app.addHook('preClose',async()=>{await stopPush?.();});
    }
    const billingWorker=new BillingRecoveryWorker(pool,billing);
    const storageWorker=storage?new StorageCleanupWorker(pool,storage):null;
    registerMonitoredWorkers(app,new WorkerMonitor(pool),[
      {name:'PASSWORD_MAIL',enabled:true,pollMs:5000,run:async()=>cycleOutcome(await recovery.deliverOne())},
      {name:'ACCOUNT_MAIL',enabled:true,pollMs:5000,run:async()=>cycleOutcome(await account.deliverOne())},
      {name:'CARE_MAIL',enabled:careConfig.CARE_MAIL_WORKER_ENABLED,pollMs:5000,run:async()=>cycleOutcome(await care.mail.deliverOne())},
      {name:'BILLING_RECOVERY',enabled:Boolean(paymentProvider)&&billingConfig.BILLING_RECOVERY_WORKER_ENABLED,pollMs:billingConfig.BILLING_RECOVERY_POLL_MS,run:async()=>cycleOutcome(await billingWorker.runOne())},
      {name:'STORAGE_CLEANUP',enabled:Boolean(storage)&&storageConfig.STORAGE_CLEANUP_ENABLED,pollMs:storageConfig.STORAGE_CLEANUP_POLL_MS,run:async()=>{
        if(!storageWorker)return 'ERROR';let scanFailed=false;
        try{await storageWorker.scanPage();}catch{scanFailed=true;}
        const outcome=cycleOutcome(await storageWorker.deleteOne());return scanFailed?'RETRY':outcome;
      }},
    ]);
    app.addHook('onClose',async()=>{s3?.destroy();});
    app.addHook('onClose',async()=>{kms?.destroy();});
    app.addHook('onClose', async () => { await pool.end(); });
    for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => {
      const timer = setTimeout(() => process.exit(1), 10000).unref();
      void app.close().then(() => { clearTimeout(timer); }).catch(() => process.exit(1));
    });
    startupStage = 'listen';
    await app.listen({ host: config.HOST, port: config.PORT });
  } catch (error) { await pool.end(); throw error; }
}
void main().catch((error: unknown) => {
  const rawCode = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
  const code = typeof rawCode === 'string' && ['EADDRINUSE', 'EACCES', 'ECONNREFUSED', 'ENOTFOUND', 'ETIMEDOUT', '28P01', '42501'].includes(rawCode) ? rawCode : 'STARTUP_FAILED';
  process.stderr.write(error instanceof ActivityTimeZoneMismatchError
    ? `API startup failed: ${error.message}\n`
    : error instanceof DatabaseSecurityTimeoutError
    ? 'API startup failed: database security verification timed out (30s per query, 60s total); check database load and locks\n'
    : `API startup failed [${startupStage}/${code}]; verify configuration and database provisioning\n`);
  process.exitCode = 1;
});
