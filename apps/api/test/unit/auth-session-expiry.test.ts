import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

// Regressao: o vencimento da sessao deve caber na janela aceita pelo banco (<= now()+30 dias) mesmo com
// pequenos atrasos do relogio do banco. O servico usa uma margem fixa em todos os pontos de criacao de sessao.
describe('vencimento da sessao', () => {
  const source = readFileSync(new URL('../../src/modules/auth/service.ts', import.meta.url), 'utf8');
  it('nao calcula vencimento sem a margem em nenhum ponto de criacao de sessao', () => {
    expect(source).not.toMatch(/new Date\(Date\.now\(\)\+this\.config\.REFRESH_TOKEN_TTL_DAYS\*86400000\)/);
    expect(source.match(/this\.sessionExpiry\(\)/g)?.length).toBe(3);
  });
  it('a margem mantem o vencimento maximo abaixo do teto do banco com 30 dias de TTL', () => {
    const margin = Number(/SESSION_EXPIRY_SKEW_MS\s*=\s*([\d_]+)/.exec(source)?.[1]?.replace(/_/g, ''));
    expect(margin).toBeGreaterThanOrEqual(30_000);
    vi.useFakeTimers({ now: new Date('2026-01-01T00:00:00Z') });
    const dbNowBehindApp = Date.now() - 5_000; // relogio do banco 5 s atras
    const expiry = Date.now() + 30 * 86_400_000 - margin;
    expect(expiry).toBeLessThanOrEqual(dbNowBehindApp + 30 * 86_400_000);
    vi.useRealTimers();
  });
});
