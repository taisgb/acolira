import { describe, expect, it } from 'vitest';
import { goalInput, goalObservation } from '../../src/modules/goals/contracts.js';

const base = { title: 'Meditar', measurement: 'Acalmar os pensamentos', unit: '', baseline: null, target: null };

describe('Care goals: backwards-compatible qualitative/quantitative contracts', () => {
  it('accepts a qualitative proposal without numeric values', () => {
    const value = goalInput.parse({ ...base, trackingType: 'QUALITATIVE', guidance: 'Pratique no seu ritmo.', visual: 'MEDITATION', startDate: null, reviewDate: null });
    expect(value.trackingType).toBe('QUALITATIVE');
    expect(value.unit).toBe('');
  });
  it('rejects qualitative goals with invented numeric values', () => {
    expect(goalInput.safeParse({ ...base, trackingType:'QUALITATIVE', baseline:3 }).success).toBe(false);
    expect(goalInput.safeParse({ ...base, trackingType:'QUALITATIVE', unit:'minutos' }).success).toBe(false);
  });
  it('keeps legacy numeric definitions valid', () => {
    expect(goalInput.safeParse({ ...base, unit:'minutos por dia', baseline:0,target:10 }).success).toBe(true);
  });
  it('requires measurement units on quantitative goals', () => {
    expect(goalInput.safeParse({ ...base, trackingType:'QUANTITATIVE' }).success).toBe(false);
  });
  it('rejects dates outside valid ranges', () => {
    expect(goalInput.safeParse({ ...base, trackingType:'QUALITATIVE',startDate:'2026-11-20',reviewDate:'2026-11-01' }).success).toBe(false);
  });
  it('supports qualitative experience without personal notes', () => {
    expect(goalObservation.parse({ kind:'QUALITATIVE',outcome:'PRACTICED',note:null })).toEqual({ kind:'QUALITATIVE',outcome:'PRACTICED',note:null });
  });
  it('rejects unknown properties to avoid mass assignment', () => {
    expect(goalInput.safeParse({ ...base, trackingType:'QUALITATIVE', patientId:'another-user' }).success).toBe(false);
    expect(goalObservation.safeParse({ kind:'QUALITATIVE',outcome:'PRACTICED',psychologistId:'x' }).success).toBe(false);
  });
  it('rejects oversized sensitive descriptions', () => {
    expect(goalObservation.safeParse({ kind:'QUALITATIVE',outcome:'DIFFICULT',note:'x'.repeat(501) }).success).toBe(false);
  });
});
