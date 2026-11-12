import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import legacyChecksums from '../../src/infrastructure/database/legacy-migration-checksums.json' with { type: 'json' };
import { decodeMigrationSql, matchesMigrationChecksum, migrationChecksum } from '../../src/infrastructure/database/migration-checksum.js';

describe('migration serialization compatibility', () => {
  it.each(['SELECT 1;\nSELECT 2;\n', 'SELECT 1;\r\nSELECT 2;\r\n', 'SELECT 1;\r\nSELECT 2;\n'])('decodes UTF-8 and canonicalizes only line endings: %j', sql => {
    const decoded = decodeMigrationSql(Buffer.from(sql));
    expect(decoded).toBe('SELECT 1;\nSELECT 2;\n');
    expect(matchesMigrationChecksum('0001_example.up.sql', decoded, migrationChecksum('SELECT 1;\nSELECT 2;\n'))).toBe(true);
    expect(matchesMigrationChecksum('0001_example.up.sql', decoded, migrationChecksum('SELECT 1;\r\nSELECT 2;\r\n'))).toBe(true);
  });

  it.each([Buffer.from([0xc3, 0x28]), Buffer.from('\uFEFFSELECT 1;\n'), Buffer.from('SELECT 1;\r')])('rejects invalid UTF-8, BOM and lone CR: %j', bytes => {
    expect(() => decodeMigrationSql(bytes)).toThrow();
  });

  it.each(Object.entries(legacyChecksums))('reconstructs the exact audited legacy bytes of %s', async (name, entry) => {
    const bytes = await readFile(new URL(`../../migrations/${name}`, import.meta.url));
    const sql = decodeMigrationSql(bytes);
    const lines = sql.split('\n');
    const mixed = lines.map((line, i) => line + (i < lines.length - 1 ? (entry.crlfLines.includes(i + 1) ? '\r\n' : '\n') : '')).join('');
    expect(migrationChecksum(sql)).toBe(entry.canonical);
    expect(migrationChecksum(mixed)).toBe(entry.legacy);
    expect(decodeMigrationSql(Buffer.from(mixed))).toBe(sql);
    expect(matchesMigrationChecksum(name, sql, entry.legacy)).toBe(true);
    expect(matchesMigrationChecksum(name, sql + ' ', entry.legacy)).toBe(false);
    expect(matchesMigrationChecksum('9999_renamed.up.sql', sql, entry.legacy)).toBe(false);
    expect(matchesMigrationChecksum(name, sql, '0'.repeat(64))).toBe(false);
  });

  it('rejects unaudited mixed serialization and real SQL changes', () => {
    const sql = 'SELECT 1;\nSELECT 2;\n';
    expect(matchesMigrationChecksum('0001_example.up.sql', sql, migrationChecksum('SELECT 1;\r\nSELECT 2;\n'))).toBe(false);
    expect(matchesMigrationChecksum('0001_example.up.sql', sql.replace('1', '3'), migrationChecksum(sql))).toBe(false);
  });
});
