import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { psychoeducationDraftSchema } from '../../src/modules/emotions/psychoeducation-draft.schema.js';

function json(relative: string): unknown {
  return JSON.parse(readFileSync(new URL(relative, import.meta.url), 'utf8')) as unknown;
}

const content = json('../../catalog/drafts/emotions-82-psychoeducation.v0.1.draft.json');
const manifest = json('../../catalog/drafts/psychoeducation-82-manifest.draft.json') as {
  expectedMainCount: number;
  expectedExistingVariants: number;
  expectedCandidateVariants: number;
  distribution: Record<string, number>;
  candidateVariantIds: { emotionId: string; variantId: string; family: string; name: string; order: number }[];
};
const proposedCatalog = json('../../catalog/emotions-v0.43.json') as { id: string; name: string; variants: { id: string; name: string; order: number }[] }[];
const latestTen = json('../../catalog/drafts/emotions-82-definitions.draft.json') as { published: boolean; items: { id: string; emotionId: string; name: string; definition: string; distinction: string }[] };
const operationalSeed = json('../../catalog/emotions-v0.23.json') as {
  id: string;
  name: string;
  variants: { id: string; name: string }[];
}[];

const library = psychoeducationDraftSchema.parse(content);
const main = library.definitions.filter((x) => x.kind === 'MAIN_EMOTION');
const variants = library.definitions.filter((x) => x.kind === 'VARIANT');
const candidates = variants.filter((x) => x.editorialOrigin === 'RESEARCH_EDITORIAL_V2_CANDIDATE');

const identity = (parent: string, id: string) => `${parent}:${id}`;

describe('Acolira psychoeducational draft — not published', () => {
  it('contains 12 main emotions, 82 variants and 94 complete text sets', () => {
    expect(library.definitions).toHaveLength(94);
    expect(main).toHaveLength(12);
    expect(variants).toHaveLength(82);
    expect(candidates).toHaveLength(10);
    expect(manifest.expectedMainCount).toBe(12);
  });

  it('preserves every identity, name and family from the 72-item active seed', () => {
    const saved = new Map(variants.map((x) => [identity(x.emotionId, x.variantId!), x]));
    expect(operationalSeed).toHaveLength(12);
    expect(operationalSeed.flatMap((e) => e.variants)).toHaveLength(72);
    expect(manifest.expectedExistingVariants).toBe(72);
    for (const family of operationalSeed) {
      expect(main.find((x) => x.emotionId === family.id)?.name).toBe(family.name);
      for (const v of family.variants) {
        const current = saved.get(identity(family.id, v.id));
        expect(current).toBeDefined();
        expect(current?.name).toBe(v.name);
        expect(current?.family).toBe(family.name);
        expect(current?.editorialOrigin).not.toBe('RESEARCH_EDITORIAL_V2_CANDIDATE');
      }
    }
  });

  it('matches exactly the ten proposed candidates and their preassigned UUIDs', () => {
    expect(manifest.candidateVariantIds).toHaveLength(10);
    expect(manifest.expectedCandidateVariants).toBe(10);
    const expected = new Set(manifest.candidateVariantIds.map((x) => identity(x.emotionId, x.variantId)));
    const actual = new Set(candidates.map((x) => identity(x.emotionId, x.variantId!)));
    expect(actual).toEqual(expected);
    for (const item of manifest.candidateVariantIds) {
      const found = candidates.find((x) => x.variantId === item.variantId);
      expect(found?.name).toBe(item.name);
      expect(found?.family).toBe(item.family);
      expect(item.order).toBeGreaterThanOrEqual(7);
    }
    const historical = new Set(['Diversão', 'Pesar']);
    expect(candidates.filter((x) => historical.has(x.name)).map((x) => x.name).sort()).toEqual([...historical].sort());
  });

  it('matches every identity of the current 82-variant proposal without changing the operational seed', () => {
    expect(proposedCatalog).toHaveLength(12);
    const publishedProposal = new Map(variants.map((x) => [identity(x.emotionId, x.variantId!), x]));
    for (const family of proposedCatalog) {
      expect(main.find((x) => x.emotionId === family.id)?.name).toBe(family.name);
      for (const item of family.variants) {
        const entry = publishedProposal.get(identity(family.id, item.id));
        expect(entry?.name).toBe(item.name);
        expect(entry?.family).toBe(family.name);
      }
    }
    expect(proposedCatalog.flatMap((group) => group.variants)).toHaveLength(82);
  });

  it('preserves the ten candidate identities while allowing reviewed patient language', () => {
    expect(latestTen.published).toBe(false);
    expect(latestTen.items).toHaveLength(10);
    for (const expected of latestTen.items) {
      const entry = candidates.find((x) => x.variantId === expected.id);
      expect(entry?.emotionId).toBe(expected.emotionId);
      expect(entry?.name).toBe(expected.name);
      expect(entry?.shortDescription.trim().length).toBeGreaterThan(15);
      expect(entry?.differentiation.trim().length).toBeGreaterThan(15);
    }
  });

  it('allows variable numbers of options rather than imposing six or ten', () => {
    const distribution = Object.fromEntries(operationalSeed.map((e) => [e.name, variants.filter((x) => x.family === e.name).length]));
    expect(distribution).toEqual(manifest.distribution);
    expect(new Set(Object.values(distribution)).size).toBeGreaterThan(1);
    expect(Object.values(distribution).reduce((sum, count) => sum + count, 0)).toBe(82);
  });

  it('retains 24 legacy drafts with contextual sources and mandatory individual-review flags', () => {
    const legacy = variants.filter((x) => x.editorialOrigin === 'LEGACY_24_EDITORIAL_DRAFT');
    expect(legacy).toHaveLength(24);
    expect(legacy.every((x) => x.researchSourceIds.length > 0)).toBe(true);
    expect(legacy.every((x) => x.researchSourceIds.some((id) => id.startsWith('REVIEW_')))).toBe(true);
    expect(legacy.every((x) => x.sourceVerificationStatus === 'SOURCE_VERIFICATION_PENDING')).toBe(true);
    expect(library.definitions.every((x) => x.reviewStatus === 'PENDING_CLINICAL_REVIEW')).toBe(true);
  });

  it('keeps every patient-facing explanation concise and free of publication approvals', () => {
    expect(library.contentVersion).toContain('draft');
    for (const entry of library.definitions) {
      expect(entry.shortDescription.length).toBeLessThanOrEqual(160);
      expect(entry.expandedDescription.length).toBeLessThanOrEqual(380);
      expect(entry.everydayExample.trim()).not.toBe('');
      expect(entry.reflectionPrompt.trim()).not.toBe('');
      expect(entry.differentiation.trim()).not.toBe('');
      expect(entry.reviewStatus).toBe('PENDING_CLINICAL_REVIEW');
      expect(entry.sourceVerificationStatus).toBe('SOURCE_VERIFICATION_PENDING');
      expect(entry.researchSourceIds.length).toBeGreaterThan(0);
    }
  });

  it('does not publish content or validate unsupported bibliography IDs', () => {
    expect(library.status).toBe('DRAFT_NOT_PUBLISHED');
    expect(library.publishingAllowed).toBe(false);
    expect(library.clinicalApproval).toBe(false);
    expect(psychoeducationDraftSchema.safeParse({ ...library, publishingAllowed: true }).success).toBe(false);
    const unknown = structuredClone(library);
    unknown.definitions[0]!.researchSourceIds.push('NONEXISTENT_REFERENCE');
    expect(psychoeducationDraftSchema.safeParse(unknown).success).toBe(false);
  });

  it('rejects duplicate identifiers and a variant assigned to an incorrect emotion family', () => {
    const duplicate = structuredClone(library);
    duplicate.definitions.push(structuredClone(duplicate.definitions[0]!));
    expect(psychoeducationDraftSchema.safeParse(duplicate).success).toBe(false);
    const incorrect = structuredClone(library);
    const firstVariant = incorrect.definitions.find((x) => x.kind === 'VARIANT')!;
    firstVariant.emotionId = '01996c00-0000-7000-8000-000000000004';
    expect(psychoeducationDraftSchema.safeParse(incorrect).success).toBe(false);
  });
});
