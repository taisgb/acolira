import currentCatalog from '../../../catalog/emotions-v0.23.json' with { type: 'json' };
import editorialDraft from '../../../catalog/drafts/emotions-82-psychoeducation.v0.1.draft.json' with { type: 'json' };
import { psychoeducationDraftSchema } from './psychoeducation-draft.schema.js';

/** A development-only preview. Nothing in this module approves or publishes clinical content. */
export type PsychoeducationEntry = {
  kind: 'MAIN_EMOTION' | 'VARIANT';
  emotionId: string;
  variantId: string | null;
  name: string;
  shortDescription: string;
  expandedDescription: string;
  everydayExample: string;
  reflectionPrompt: string;
  differentiation: string;
};
export type PsychoeducationPreview = {
  version: string;
  preview: true;
  entries: PsychoeducationEntry[];
};

// Explicit opt-in, hard-disabled in production until professional approval is recorded.
export function previewEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NODE_ENV === 'development' && env.ACOLIRA_PSYCHOEDUCATION_PREVIEW === 'true';
}

let memo: PsychoeducationPreview | undefined;
export function psychoeducationPreview(): PsychoeducationPreview {
  if (memo) return memo;
  const library = psychoeducationDraftSchema.parse(editorialDraft);
  // Enforce that neither candidate variants nor retired variants can leak through this endpoint.
  const known = new Map<string, { kind: PsychoeducationEntry['kind']; name: string; emotionId: string; variantId: string | null }>();
  for (const group of currentCatalog) {
    known.set(`${group.id}/`, { kind: 'MAIN_EMOTION', emotionId: group.id, variantId: null, name: group.name });
    for (const variant of group.variants) {
      known.set(`${group.id}/${variant.id}`, { kind: 'VARIANT', emotionId: group.id, variantId: variant.id, name: variant.name });
    }
  }
  if (known.size !== 84) throw new Error('Expected 12 active families and 72 active variants');
  const byKey = new Map(library.definitions.map(entry => [`${entry.emotionId}/${entry.variantId ?? ''}`, entry]));
  const entries: PsychoeducationEntry[] = [];
  for (const [key, item] of known) {
    const definition = byKey.get(key);
    if (!definition || definition.name !== item.name || definition.kind !== item.kind) {
      throw new Error(`Psychoeducation preview does not match active catalog: ${key}`);
    }
    const { kind, emotionId, variantId, name, shortDescription, expandedDescription, everydayExample, reflectionPrompt, differentiation } = definition;
    entries.push({ kind, emotionId, variantId, name, shortDescription, expandedDescription, everydayExample, reflectionPrompt, differentiation });
  }
  memo = { version: library.contentVersion, preview: true, entries };
  return memo;
}

/** Second allowlist: respect current DB visibility, including deliberate deactivations. */
export function filterPreviewByActive(
  preview: PsychoeducationPreview,
  active: ReadonlyArray<{ id: string; variants: ReadonlyArray<{ id: string }> }>,
): PsychoeducationPreview {
  const visible = new Set<string>();
  for (const group of active) {
    visible.add(`${group.id}/`);
    for (const v of group.variants) visible.add(`${group.id}/${v.id}`);
  }
  return { ...preview, entries: preview.entries.filter(e => visible.has(`${e.emotionId}/${e.variantId ?? ''}`)) };
}
