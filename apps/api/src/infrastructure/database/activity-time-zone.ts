import type pg from 'pg';

/** Erro de configuração: sem dados sensíveis, apenas os dois nomes IANA de fallback (não são dados pessoais). */
export class ActivityTimeZoneMismatchError extends Error {
  constructor(readonly configured: string, readonly database: string) {
    super(`ACTIVITY_TIME_ZONE (${configured}) difere do fallback do banco (${database}). Ajuste a variável ou crie uma migration que altere app.activity_fallback_time_zone().`);
    this.name = 'ActivityTimeZoneMismatchError';
  }
}

/** Função pura: lança se o fallback da aplicação divergir do fallback SQL. */
export function compareActivityTimeZone(configured: string, database: string | null | undefined): void {
  if (typeof database !== 'string' || database.length === 0) throw new Error('Fallback de fuso do banco indisponível (app.activity_fallback_time_zone()).');
  if (configured !== database) throw new ActivityTimeZoneMismatchError(configured, database);
}

/** Leitura apenas: consulta o fallback SQL e compara com env.ACTIVITY_TIME_ZONE. */
export async function assertActivityTimeZoneMatchesDatabase(pool: pg.Pool, configured: string): Promise<void> {
  const row = (await pool.query<{ tz: string | null }>('SELECT app.activity_fallback_time_zone() AS tz')).rows[0];
  compareActivityTimeZone(configured, row?.tz);
}
