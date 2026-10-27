import { describe, expect, it } from 'vitest';
import { permittedPath, publicPath } from '../../src/lib/gateway';

const goal = '/care-goals/01a15a15-1482-74a9-aa2a-0c8d4ee7d6c7';
describe('care goal check-in gateway', () => {
  it('forwards the check-in endpoint while keeping it authenticated', () => {
    expect(permittedPath(goal + '/check-ins')).toBe(true);
    expect(publicPath(goal + '/check-ins')).toBe(false);
    expect(permittedPath(goal + '/observations')).toBe(true);
    expect(permittedPath(goal)).toBe(true);
  });
  it('rejects invalid identifiers, extra segments and encoded paths', () => {
    for (const path of ['/care-goals/invalid/check-ins', goal + '/check-ins/private', goal + '/check-ins/', goal + '/check-ins%2fprivate', goal + '/check-ins/../observations', goal + '/check-ins?admin=true']) {
      expect(permittedPath(path), path).toBe(false);
    }
  });
});
