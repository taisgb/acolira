import { drizzle } from 'drizzle-orm/node-postgres';
import type pg from 'pg';
import * as schema from './schema.js';
import * as toolSchema from './tool-schema.js';

// Only accept the transaction client from withIdentity for domain repositories.
// A global ORM bound to the pool would bypass the transaction's RLS context.
export function transactionOrm(client: pg.PoolClient) { return drizzle(client,{schema:{...schema,...toolSchema}}); }
