import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

// migrations.applied valida nome+checksum; não renomear migrations já aplicadas.
const migrationsDir = fileURLToPath(new URL('../../migrations/', import.meta.url));
const legacyAppliedPrefixes = new Set(['0043', '0055', '0057']);
const legacyMaxFilesPerPrefix = 2;

function prefixCounts(): Map<string, string[]> {
  const byPrefix = new Map<string, string[]>();
  for (const name of readdirSync(migrationsDir)) {
    const prefix = /^(\d{4})_.+\.up\.sql$/.exec(name)?.[1];
    if (!prefix) continue;
    byPrefix.set(prefix, [...(byPrefix.get(prefix) ?? []), name]);
  }
  return byPrefix;
}

it('rejects repeated migration prefixes outside the legacy applied allowlist', () => {
  const offenders = [...prefixCounts()]
    .filter(([prefix, names]) => names.length > 1 && !legacyAppliedPrefixes.has(prefix))
    .map(([prefix, names]) => `${prefix}: ${names.join(', ')}`);

  expect(offenders).toEqual([]);
});

it('keeps allowlisted legacy prefixes limited to their applied pair', () => {
  const counts = prefixCounts();
  const oversized = [...legacyAppliedPrefixes]
    .map(prefix => ({ prefix, count: counts.get(prefix)?.length ?? 0 }))
    .filter(({ count }) => count > legacyMaxFilesPerPrefix);

  expect(oversized).toEqual([]);
});
