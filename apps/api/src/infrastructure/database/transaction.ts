import type pg from 'pg';
import { z } from 'zod';
import type { Identity } from '../../security/authentication.js';

const identitySchema = z.strictObject({ userId: z.uuid(), role: z.enum(['PATIENT', 'PSYCHOLOGIST', 'ADMIN']), sessionId:z.uuid().optional() });
export async function withIdentity<T>(pool: pg.Pool, identity: Identity, operation: (client: pg.PoolClient) => Promise<T>, options?:{repeatableRead:boolean}): Promise<T> {
  const trusted = identitySchema.parse(identity);
  const client = await pool.connect();
  let broken = false;
  try {
    await client.query(options?.repeatableRead?'BEGIN ISOLATION LEVEL REPEATABLE READ':'BEGIN');
    await client.query(`SELECT set_config('app.user_id', $1, true), set_config('app.role', $2, true), set_config('app.session_id', $3, true)`, [trusted.userId, trusted.role, trusted.sessionId??'']);
    const result = await operation(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { broken = true; }
    throw error;
  } finally { client.release(broken); }
}
