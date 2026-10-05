import { createHmac, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import type { FastifyRequest } from 'fastify';

export function rateLimitKey(request: FastifyRequest, secret = ''): string {
  if (request.identity) return `user:${request.identity.userId}`;
  const origin = request.headers['x-acolira-client-ip'];
  const time = request.headers['x-acolira-origin-time'];
  const signature = request.headers['x-acolira-origin-signature'];
  if (secret.length >= 32 && typeof origin === 'string' && isIP(origin) && typeof time === 'string' && /^\d{13}$/.test(time) && Math.abs(Date.now() - Number(time)) <= 30000 && typeof signature === 'string' && /^[a-f0-9]{64}$/.test(signature)) {
    const expected = createHmac('sha256', secret).update(`${time}\n${request.method}\n${request.url}\n${origin}`).digest();
    if (timingSafeEqual(expected, Buffer.from(signature, 'hex'))) return `origin:${origin}`;
  }
  return `ip:${request.ip}`;
}
