import { describe, expect, it } from 'vitest';
import { completesOneTimeAction } from '../../src/modules/goals/contracts.js';

describe('one-time action completion', () => {
  it('closes only an ACTION explicitly marked DONE', () => {
    expect(completesOneTimeAction('ACTION', 'DONE')).toBe(true);
    for (const outcome of ['PARTIAL', 'NOT_DONE', 'NO_OPPORTUNITY'] as const) {
      expect(completesOneTimeAction('ACTION', outcome)).toBe(false);
    }
    for (const trackingType of ['FREQUENCY', 'BEHAVIORAL', 'QUALITATIVE', 'QUANTITATIVE', undefined]) {
      expect(completesOneTimeAction(trackingType, 'DONE')).toBe(false);
    }
  });
});
