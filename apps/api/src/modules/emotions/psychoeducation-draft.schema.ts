import { z } from 'zod';

/**
 * Schema for offline editorial drafts only.
 * Do not import this file into HTTP routes, OpenAPI, application seeds or builds
 * that expose draft assets to clients. A valid document is NOT approved content.
 */
const nonBlank = z.string().trim().min(1);
const uuid = z.string().uuid();

const sourceSchema = z.object({
  title: nonBlank,
  url: z.url().refine((url) => url.startsWith('https://'), 'Only HTTPS references are allowed'),
  verificationStatus: z.enum(['SOURCE_PAGE_CHECKED', 'SOURCE_VERIFICATION_PENDING']),
  scope: z.literal('FUNDAMENTACAO_GERAL_NAO_VALIDA_TEXTO_INDIVIDUAL'),
}).strict();

const definitionSchema = z.object({
  kind: z.enum(['MAIN_EMOTION', 'VARIANT']),
  emotionId: uuid,
  variantId: uuid.nullable(),
  family: nonBlank,
  name: nonBlank,
  shortDescription: nonBlank,
  expandedDescription: nonBlank,
  everydayExample: nonBlank,
  reflectionPrompt: nonBlank,
  differentiation: nonBlank,
  researchSourceIds: z.array(nonBlank),
  sourceVerificationStatus: z.literal('SOURCE_VERIFICATION_PENDING'),
  reviewStatus: z.literal('PENDING_CLINICAL_REVIEW'),
  editorialOrigin: z.enum([
    'RESEARCH_EDITORIAL_V2',
    'LEGACY_24_EDITORIAL_DRAFT',
    'RESEARCH_EDITORIAL_V2_CANDIDATE',
  ]),
}).strict().superRefine((entry, ctx) => {
  if (entry.kind === 'MAIN_EMOTION' && entry.variantId !== null) {
    ctx.addIssue({ code: 'custom', message: 'Main emotion cannot have a variantId', path: ['variantId'] });
  }
  if (entry.kind === 'VARIANT' && entry.variantId === null) {
    ctx.addIssue({ code: 'custom', message: 'Variant requires its own UUID', path: ['variantId'] });
  }
  if (new Set(entry.researchSourceIds).size !== entry.researchSourceIds.length) {
    ctx.addIssue({ code: 'custom', message: 'Duplicate researchSourceIds', path: ['researchSourceIds'] });
  }
});

export const psychoeducationDraftSchema = z.object({
  product: z.literal('Acolira'),
  contentVersion: nonBlank,
  language: z.literal('pt-BR'),
  status: z.literal('DRAFT_NOT_PUBLISHED'),
  publishingAllowed: z.literal(false),
  clinicalApproval: z.literal(false),
  lastEditorialPreparation: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  catalogState: z.object({
    activeVariantCount: z.number().int().nonnegative(),
    candidateVariantCount: z.number().int().nonnegative(),
    totalDraftVariantCount: z.number().int().nonnegative(),
    mainEmotionCount: z.number().int().positive(),
    basis: nonBlank,
  }).strict(),
  notice: nonBlank,
  sources: z.record(nonBlank, sourceSchema),
  definitions: z.array(definitionSchema).nonempty(),
}).strict().superRefine((library, ctx) => {
  const ids = new Set<string>();
  const mains = new Map<string, string>();
  let mainCount = 0;
  let variants = 0;
  let candidates = 0;
  for (const [index, entry] of library.definitions.entries()) {
    const key = `${entry.emotionId}/${entry.variantId ?? ''}`;
    if (ids.has(key)) {
      ctx.addIssue({ code: 'custom', message: `Repeated catalog identity ${key}`, path: ['definitions', index] });
    }
    ids.add(key);
    if (entry.kind === 'MAIN_EMOTION') {
      mainCount += 1;
      if (entry.name !== entry.family) {
        ctx.addIssue({ code: 'custom', message: 'Main name must equal its family', path: ['definitions', index, 'name'] });
      }
      mains.set(entry.emotionId, entry.family);
    } else {
      variants += 1;
    }
    if (entry.editorialOrigin === 'RESEARCH_EDITORIAL_V2_CANDIDATE') candidates += 1;
    if (entry.researchSourceIds.length === 0 && entry.sourceVerificationStatus !== 'SOURCE_VERIFICATION_PENDING') {
      ctx.addIssue({ code: 'custom', message: 'Missing bibliography requires a pending marker', path: ['definitions', index] });
    }
    for (const [i, sid] of entry.researchSourceIds.entries()) {
      if (!Object.hasOwn(library.sources, sid)) {
        ctx.addIssue({ code: 'custom', message: `Unknown source ${sid}`, path: ['definitions', index, 'researchSourceIds', i] });
      }
    }
  }
  for (const [index, entry] of library.definitions.entries()) {
    if (mains.get(entry.emotionId) !== entry.family) {
      ctx.addIssue({ code: 'custom', message: 'Unknown parent or incorrect family', path: ['definitions', index, 'emotionId'] });
    }
  }
  const state = library.catalogState;
  if (mainCount !== state.mainEmotionCount || variants !== state.totalDraftVariantCount || candidates !== state.candidateVariantCount || variants - candidates !== state.activeVariantCount) {
    ctx.addIssue({ code: 'custom', message: 'Counts do not match metadata', path: ['catalogState'] });
  }
});

export type PsychoeducationDraft = z.infer<typeof psychoeducationDraftSchema>;
