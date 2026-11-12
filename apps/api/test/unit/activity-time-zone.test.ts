import { describe, expect, it } from 'vitest';
import { ActivityTimeZoneMismatchError, compareActivityTimeZone } from '../../src/infrastructure/database/activity-time-zone.js';

describe('compareActivityTimeZone', () => {
  it('aceita fusos iguais', () => {
    expect(() => compareActivityTimeZone('America/Sao_Paulo', 'America/Sao_Paulo')).not.toThrow();
  });
  it('recusa fusos divergentes com mensagem clara e sem dado sensível', () => {
    expect(() => compareActivityTimeZone('America/Manaus', 'America/Sao_Paulo')).toThrow(ActivityTimeZoneMismatchError);
    expect(() => compareActivityTimeZone('America/Manaus', 'America/Sao_Paulo')).toThrow(
      'ACTIVITY_TIME_ZONE (America/Manaus) difere do fallback do banco (America/Sao_Paulo). Ajuste a variável ou crie uma migration que altere app.activity_fallback_time_zone().');
  });
  it('recusa resposta vazia do banco', () => {
    for (const value of [null, undefined, '']) expect(() => compareActivityTimeZone('America/Sao_Paulo', value)).toThrow(/indispon/);
  });
});
