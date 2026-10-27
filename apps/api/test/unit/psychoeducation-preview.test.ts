import { describe, expect, it } from 'vitest';
import currentCatalog from '../../catalog/emotions-v0.23.json' with { type: 'json' };
import proposedCatalog from '../../catalog/emotions-v0.43.json' with { type: 'json' };
import { filterPreviewByActive, previewEnabled, psychoeducationPreview } from '../../src/modules/emotions/psychoeducation-preview.js';

describe('Psychoeducation preview (non-production and non-published)', () => {
  it('defaults to unavailable and refuses production even when explicitly enabled', () => {
    expect(previewEnabled({})).toBe(false);
    expect(previewEnabled({ ACOLIRA_PSYCHOEDUCATION_PREVIEW: 'true', NODE_ENV: 'production' })).toBe(false);
    expect(previewEnabled({ ACOLIRA_PSYCHOEDUCATION_PREVIEW: 'true', NODE_ENV: 'development' })).toBe(true);
  });
  it('further restricts explanations to variants actually active in the database', () => {
    const first = currentCatalog[0]!;
    const visible = filterPreviewByActive(psychoeducationPreview(), [{id:first.id,variants:[{id:first.variants[0]!.id}]}]);
    expect(visible.entries).toHaveLength(2);
    expect(visible.entries.map(e=>e.name)).toEqual([first.name,first.variants[0]!.name]);
  });
  it('serves only 12 main emotions and 72 operational variants with unique identities', () => {
    const result = psychoeducationPreview();
    expect(result.preview).toBe(true);
    expect(result.entries).toHaveLength(84);
    expect(result.entries.filter(e => e.kind === 'MAIN_EMOTION')).toHaveLength(12);
    expect(result.entries.filter(e => e.kind === 'VARIANT')).toHaveLength(72);
    const active = new Set(currentCatalog.flatMap(group => [ `${group.id}/`, ...group.variants.map(v => `${group.id}/${v.id}`) ]));
    const preview = new Set(result.entries.map(e => `${e.emotionId}/${e.variantId ?? ''}`));
    expect(preview).toEqual(active);
    const candidateIds = proposedCatalog.flatMap(g => g.variants.slice(6).map(v => v.id));
    expect(candidateIds).toHaveLength(10);
    expect(result.entries.every(e => !candidateIds.includes(e.variantId ?? ''))).toBe(true);
    for (const entry of result.entries) {
      for (const key of ['shortDescription','expandedDescription','everydayExample','reflectionPrompt','differentiation'] as const) {
        expect(entry[key].trim().length).toBeGreaterThan(0);
      }
      expect(Object.keys(entry).some(k => k==='researchSourceIds' || k==='sourceVerificationStatus')).toBe(false);
    }
  });
});
