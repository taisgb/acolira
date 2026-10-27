import currentCatalog from '../../../catalog/emotions-v0.43.json' with { type: 'json' };
import publishedCatalog from '../../../catalog/psychoeducation-v2.pt-BR.json' with { type: 'json' };
import { z } from 'zod';

const entrySchema = z.strictObject({
  kind: z.enum(['MAIN_EMOTION', 'VARIANT']), emotionId: z.uuid(), variantId: z.uuid().nullable(),
  name: z.string().trim().min(1), shortDescription: z.string().trim().min(1),
  expandedDescription: z.string().trim().min(1), everydayExample: z.string().trim().min(1),
  reflectionPrompt: z.string().trim().min(1), differentiation: z.string().trim().min(1),
});
const fileSchema = z.strictObject({
  version: z.string().min(1), language: z.literal('pt-BR'),
  purpose: z.literal('INFORMATIONAL_ONLY'), clinicalValidationClaim: z.literal(false),
  entries: z.array(entrySchema),
});
export type PsychoeducationEntry = z.infer<typeof entrySchema>;
export type PsychoeducationResult = { version: string | null; enabled: boolean; entries: PsychoeducationEntry[] };

/** Server-controlled opt-in. Disabled by default in every environment, including production. */
export function psychoeducationEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.ACOLIRA_PSYCHOEDUCATION_ENABLED === 'true';
}

/** Enforce exact catalog identities and names so only approved, active database variants appear. */
function loadPublished(): Readonly<{ version: string; entries: PsychoeducationEntry[] }> {
  const published = fileSchema.parse(publishedCatalog);
  const expected = new Map<string, string>();
  for (const group of currentCatalog) {
    expected.set(`${group.id}/`, group.name);
    for (const variant of group.variants) expected.set(`${group.id}/${variant.id}`, variant.name);
  }
  if (expected.size !== 94 || published.entries.length !== expected.size) throw new Error('Unexpected psychoeducation catalog size');
  const actual = new Set<string>();
  for (const entry of published.entries) {
    const key = `${entry.emotionId}/${entry.variantId ?? ''}`;
    const name = expected.get(key);
    if (!name || name !== entry.name || actual.has(key) ||
        (entry.kind === 'MAIN_EMOTION') !== (entry.variantId === null)) {
      throw new Error('Psychoeducation content does not match the operational catalog');
    }
    actual.add(key);
  }
  return published;
}
const PUBLISHED = loadPublished();

/** Current authorization and RLS visibility take precedence over the versioned snapshot. */
export function psychoeducationForActive(
  active: ReadonlyArray<{ id: string; variants: ReadonlyArray<{ id: string }> }>,
): PsychoeducationResult {
  const visible = new Set<string>();
  for (const group of active) {
    visible.add(`${group.id}/`);
    for (const variant of group.variants) visible.add(`${group.id}/${variant.id}`);
  }
  return {
    version: PUBLISHED.version, enabled: true,
    entries: PUBLISHED.entries.filter(e => visible.has(`${e.emotionId}/${e.variantId ?? ''}`)),
  };
}
export function disabledPsychoeducation(): PsychoeducationResult {
  return {version: null, enabled: false, entries: []};
}
