import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AppError } from '../../shared/errors.js';
import type { AuthService } from './service.js';
import { errorResponses, loginSchema, passwordSchema, profileSchema, refreshSchema, registerSchema, sessionSchema, tokensSchema, userSchema } from './contracts.js';

function principal(request: FastifyRequest) {
  if (!request.identity || !request.sessionId) throw new AppError('AUTHENTICATION_REQUIRED',401);
  return {identity:request.identity,sessionId:request.sessionId};
}
export function authRoutes(instance: FastifyInstance, auth: AuthService | undefined): void {
  const app = instance.withTypeProvider<ZodTypeProvider>();
  const service = () => { if (!auth) throw new AppError('AUTHENTICATION_UNAVAILABLE',503); return auth; };
  app.post('/api/v1/auth/register-invitation',{config:{public:true,rateLimit:{max:5,timeWindow:'5 minutes'}},schema:{tags:['Invitations'],security:[],body:z.strictObject({token:z.string().regex(/^[A-Za-z0-9_-]{43}$/),displayName:z.string().trim().min(1).max(100),password:passwordSchema}),response:{200:tokensSchema,...errorResponses}}},async r=>service().registerInvitation(r.body));
  app.post('/api/v1/auth/register', {
    config:{public:true,rateLimit:{max:5,timeWindow:'5 minutes'}},
    schema:{tags:['Auth'],security:[],summary:'Register a patient or psychologist; uniform response for existing email',body:registerSchema,response:{202:z.strictObject({status:z.literal('accepted')}),...errorResponses}},
  },async (request,reply) => { await service().register(request.body); return reply.code(202).send({status:'accepted'}); });
  app.post('/api/v1/auth/login', {
    config:{public:true,rateLimit:{max:10,timeWindow:'1 minute'}},
    schema:{tags:['Auth'],security:[],summary:'Create a patient or psychologist session; administrators use the MFA login',body:loginSchema,response:{200:tokensSchema,...errorResponses}},
  },async request => service().login(request.body.email,request.body.password));
  app.post('/api/v1/auth/refresh', {
    config:{public:true,rateLimit:{max:30,timeWindow:'1 minute'}},
    schema:{tags:['Auth'],security:[],summary:'Rotate an opaque refresh token; reuse revokes its session',body:refreshSchema,response:{200:tokensSchema,...errorResponses}},
  },async request => service().refresh(request.body.refreshToken));
  app.post('/api/v1/auth/logout', {
    schema:{tags:['Auth'],summary:'Revoke the current session and its refresh token family',response:{204:z.null(),...errorResponses}},
  },async (request,reply) => { const p=principal(request); await service().revoke(p.identity,p.sessionId); return reply.code(204).send(null); });
  app.post('/api/v1/auth/logout-all', {
    schema:{tags:['Auth'],summary:'Revoke every session owned by the authenticated user',response:{204:z.null(),...errorResponses}},
  },async (request,reply) => { await service().revoke(principal(request).identity,null); return reply.code(204).send(null); });
  app.get('/api/v1/auth/sessions', {
    schema:{tags:['Auth'],summary:'List up to 100 active own sessions, newest first',response:{200:z.array(sessionSchema),...errorResponses}},
  },async request => { const p=principal(request); return service().listSessions(p.identity,p.sessionId); });
  app.delete('/api/v1/auth/sessions/:sessionId', {
    schema:{tags:['Auth'],summary:'Revoke one own session; unrelated and unknown IDs return 404',params:z.strictObject({sessionId:z.uuid()}),response:{204:z.null(),...errorResponses}},
  },async (request,reply) => { await service().revoke(principal(request).identity,request.params.sessionId); return reply.code(204).send(null); });
  app.post('/api/v1/auth/password', {
    config:{rateLimit:{max:5,timeWindow:'5 minutes'}},
    schema:{tags:['Auth'],summary:'Change password after reauthentication and revoke all sessions',body:z.strictObject({currentPassword:z.string().min(1).max(128),newPassword:passwordSchema}),response:{204:z.null(),...errorResponses}},
  },async (request,reply) => { await service().changePassword(principal(request).identity,request.body.currentPassword,request.body.newPassword); return reply.code(204).send(null); });
  app.get('/api/v1/me', {schema:{tags:['Users'],summary:'Read own profile',response:{200:userSchema,...errorResponses}}},async request => service().me(principal(request).identity));
  app.patch('/api/v1/me', {schema:{tags:['Users'],summary:'Update own display name; role/email are immutable here',body:profileSchema,response:{200:userSchema,...errorResponses}}},async request => service().updateProfile(principal(request).identity,request.body.displayName));
}

