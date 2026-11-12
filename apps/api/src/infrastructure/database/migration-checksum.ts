import { createHash } from 'node:crypto';
import legacyChecksums from './legacy-migration-checksums.json' with { type: 'json' };

/** Execute and hash the same UTF-8/LF text on every platform. Never repair encoding silently. */
export function decodeMigrationSql(bytes: Uint8Array): string {
  const sql = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  if (sql.startsWith('\uFEFF') || /\r(?!\n)/.test(sql)) {
    throw new Error('Migration requires UTF-8 without BOM and LF or CRLF line endings');
  }
  return sql.replace(/\r\n/g, '\n');
}

export function migrationChecksum(sql: string): string {
  return createHash('sha256').update(sql).digest('hex');
}

/**
 * Preserve applied history: uniform LF/CRLF is reproducible from the canonical SQL.
 * Mixed legacy files need the exact audited name AND both hashes. A legacy hash
 * alone must never authorize changed SQL. See apps/api/migrations/HISTORY.md.
 */
export function matchesMigrationChecksum(name: string, canonicalSql: string, recorded: string): boolean {
  const canonical = migrationChecksum(canonicalSql);
  if (canonical === recorded || migrationChecksum(canonicalSql.replace(/\n/g, '\r\n')) === recorded) return true;
  const legacy = (legacyChecksums as Record<string, { canonical: string; legacy: string }>)[name];
  return Boolean(legacy && legacy.canonical === canonical && legacy.legacy === recorded);
}
