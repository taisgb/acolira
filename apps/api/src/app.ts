import {professionalNotificationRoutes} from './modules/notifications/routes.js';
import type {ProfessionalNotificationService} from './modules/notifications/service.js';
import { goalRoutes } from './modules/goals/routes.js';
import type { GoalService } from './modules/goals/service.js';
import {accountRoutes} from './modules/account/routes.js';
import {pushDeviceRoutes} from './modules/push-devices/routes.js';
import type { PushDeviceService } from './modules/push-devices/service.js';
import type {AccountService} from './modules/account/service.js';
import { toolRoutes } from './modules/tools/routes.js';
import type { ToolService } from './modules/tools/service.js';
import { reportRoutes } from './modules/reports/routes.js';
import type { ReportService } from './modules/reports/service.js';
import { adminRoutes } from './modules/admin/routes.js';
import type { AdminService } from './modules/admin/service.js';
import { analyticsRoutes } from './modules/analytics/routes.js';
import type { AnalyticsService } from './modules/analytics/service.js';
import { recoveryRoutes } from './modules/password-recovery/routes.js';
import { accountRecoveryRoutes } from './modules/account-recovery/routes.js';
import type { AccountRecoveryService } from './modules/account-recovery/service.js';
import type { PasswordRecoveryService } from './modules/password-recovery/service.js';
import { randomUUID } from 'node:crypto';
import Fastify, { LogController, type FastifyError } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import { z } from 'zod';
import { jsonSchemaTransform, serializerCompiler, validatorCompiler, type ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Config } from './config/env.js';
import { loggerOptions } from './infrastructure/logger.js';
import { requireAuthentication } from './security/authentication.js';
import { rateLimitKey } from './security/rate-limit.js';
import { AppError } from './shared/errors.js';
import type { AuthService } from './modules/auth/service.js';
import { authRoutes } from './modules/auth/routes.js';
import type { CareServices } from './modules/care/services.js';
import { careRoutes } from './modules/care/routes.js';
import { billingRoutes } from './modules/billing/routes.js';
import type { BillingService } from './modules/billing/service.js';
import { sessionItemRoutes } from './modules/session-items/routes.js';
import type { SessionItemService } from './modules/session-items/service.js';
import { feedbackRoutes } from './modules/feedback/routes.js';
import type { FeedbackService } from './modules/feedback/service.js';

export async function buildApp(config: Config, dependencies: { checkDatabase: () => Promise<void>; account?:AccountService; tools?:ToolService; reports?:ReportService; auth?: AuthService; recovery?:PasswordRecoveryService; accountRecovery?:AccountRecoveryService; analytics?:AnalyticsService; admin?:AdminService; care?:CareServices; billing?:BillingService; sessionItems?:SessionItemService; pushDevices?:PushDeviceService; notifications?:ProfessionalNotificationService; feedback?:FeedbackService; goals?:GoalService }) {
  const app = Fastify({
    logger: loggerOptions(config), logController: new LogController({ disableRequestLogging: true }),
    genReqId: () => randomUUID(), requestIdHeader: false, trustProxy: config.TRUSTED_PROXY_CIDRS.length ? config.TRUSTED_PROXY_CIDRS : false,
    bodyLimit: 65536, requestTimeout: 15000, connectionTimeout: 10000,
  }).withTypeProvider<ZodTypeProvider>();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.decorateRequest('identity', null);
  app.decorateRequest('sessionId', null);
  app.addHook('onSend', async (_request, reply) => { if(!reply.hasHeader('Cache-Control'))reply.header('Cache-Control', 'no-store'); });
  app.addHook('onResponse', async (request, reply) => {
    request.log.info({ request_id: request.id, route: request.routeOptions.url ?? 'unmatched', status: reply.statusCode, duration: reply.elapsedTime }, 'request completed');
  });
  app.setErrorHandler<FastifyError>((error, request, reply) => {
    const status = error instanceof AppError ? error.statusCode : error.validation || error.statusCode === 400 || error.code==='23514' ? 400 : error.statusCode === 429 ? 429 : error.statusCode === 413 ? 413 : 500;
    const code = error instanceof AppError ? error.code : status === 400 ? 'VALIDATION_ERROR' : status === 429 ? 'RATE_LIMITED' : status === 413 ? 'PAYLOAD_TOO_LARGE' : 'INTERNAL_ERROR';
    if(error instanceof AppError && ['IDEMPOTENCY_CONFLICT','VERSION_CONFLICT','RESOURCE_NO_LONGER_AVAILABLE','EXPECTED_VERSION_REQUIRED'].includes(code))request.log.info({request_id:request.id,route:request.routeOptions.url,result:'sync_rejected',conflict_type:code},'sync rejected');
    if (status === 500) request.log.error({ request_id: request.id, code }, 'request failed');
    return reply.code(status).send({ code, requestId: request.id });
  });
  app.setNotFoundHandler((request, reply) => reply.code(404).send({ code: 'RESOURCE_NOT_FOUND', requestId: request.id }));
  await app.register(helmet);
  await app.register(cors, { origin: config.CORS_ORIGINS, credentials: false, strictPreflight: true });
  // Verify identity before generating a bucket; never use unverified JWT claims.
  app.addHook('onRequest', async request => {
    if (request.routeOptions.config.public !== true && dependencies.auth && request.headers.authorization) {
      try {
        const verified = await dependencies.auth.authenticate(request.headers.authorization);
        request.identity = verified.identity; request.sessionId = verified.sessionId;
      } catch { /* Count rejected attempts by trusted origin before denying below. */ }
    }
  });
  await app.register(rateLimit, { max: 100, timeWindow: '1 minute', keyGenerator: request => rateLimitKey(request, config.BFF_ORIGIN_SECRET) });
  // CORS handles browser preflight before auth; rate limiting also counts rejected requests.
  app.addHook('preParsing', async request => {
    if (request.routeOptions.config.public !== true && dependencies.auth && !request.identity) {
      const verified = await dependencies.auth.authenticate(request.headers.authorization);
      request.identity = verified.identity;
      request.sessionId = verified.sessionId;
    }
    await requireAuthentication(request);
  });
  await app.register(swagger, {
    openapi: { info: { title: 'Acolira API', version: '0.24.0', description: 'Identity and care domain with patient-owned encrypted content, explicit consent and RLS.' }, components: { securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } } }, security: [{ bearerAuth: [] }] },
    transform: input=>{
      const transformed=jsonSchemaTransform(input);
      if(input.url==='/api/v1/psychologist/patients/:patientId/reports.pdf'){
        transformed.schema.response={...(transformed.schema.response as Record<string,unknown>),200:{description:'Descriptive PDF download',content:{'application/pdf':{schema:{type:'string',format:'binary'}}}}};
      }
      return transformed;
    },
  });
  const status = z.strictObject({ status: z.enum(['ok', 'unavailable']) });
  app.get('/api/v1/health/live', { config: { public: true }, schema: { tags: ['Health'], security: [], response: { 200: status } } }, async () => ({ status: 'ok' as const }));
  // Readiness: uma unica checagem em andamento por vez, resultado reaproveitado por READINESS_CACHE_MS,
  // limite de tempo e rate limit proprio. A resposta nunca traz detalhes. Restrinja a rota no ingress ao monitoramento.
  let readyCache: { at: number; ok: boolean } | null = null;
  let readyInFlight: Promise<boolean> | null = null;
  const checkReady = (): Promise<boolean> => {
    if (readyCache && config.READINESS_CACHE_MS > 0 && Date.now() - readyCache.at < config.READINESS_CACHE_MS) return Promise.resolve(readyCache.ok);
    readyInFlight ??= (async () => {
      let timer: NodeJS.Timeout | undefined;
      try {
        await Promise.race([
          dependencies.checkDatabase(),
          new Promise<never>((_resolve, reject) => { timer = setTimeout(() => reject(new Error('readiness timeout')), 3000); }),
        ]);
        return true;
      } catch { return false; }
      finally { clearTimeout(timer); }
    })().then(ok => { readyCache = { at: Date.now(), ok }; readyInFlight = null; return ok; });
    return readyInFlight;
  };
  app.get('/api/v1/health/ready', { config: { public: true, rateLimit: { max: 30, timeWindow: '1 minute' } }, schema: { tags: ['Health'], security: [], response: { 200: status, 503: status } } }, async (_request, reply) => {
    if (await checkReady()) return { status: 'ok' as const };
    return reply.code(503).send({ status: 'unavailable' });
  });
  // OpenAPI is exported offline; no publicly accessible documentation endpoint.
  authRoutes(app,dependencies.auth);
  accountRoutes(app,dependencies.account);
  recoveryRoutes(app,dependencies.recovery);
  accountRecoveryRoutes(app,dependencies.accountRecovery);
  adminRoutes(app,dependencies.admin);
  analyticsRoutes(app,dependencies.analytics);
  reportRoutes(app,dependencies.reports);
  toolRoutes(app,dependencies.tools);
  careRoutes(app,dependencies.care);
  billingRoutes(app,dependencies.billing);
  sessionItemRoutes(app,dependencies.sessionItems);
  pushDeviceRoutes(app,dependencies.pushDevices);
  professionalNotificationRoutes(app,dependencies.notifications);
  feedbackRoutes(app,dependencies.feedback);
  goalRoutes(app,dependencies.goals);
  return app;
}



