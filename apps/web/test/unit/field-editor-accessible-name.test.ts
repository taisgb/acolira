import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { FieldEditor } from '../../src/features/therapeutic-tools/components/FieldEditor';
import type { ToolField } from '../../src/lib/types';

const noop = () => undefined;
const render = (field: ToolField, ariaLabel?: string, context: Record<string, unknown> = {}) =>
  renderToStaticMarkup(createElement(FieldEditor, { field, value: undefined, onChange: noop, ariaLabel, context }));

describe('FieldEditor accessible name', () => {
  it('names short text inputs and long textareas', () => {
    expect(render({ kind: 'text', min: 1, max: 80 } as ToolField, 'Primeira parte')).toContain('aria-label="Primeira parte"');
    expect(render({ kind: 'text', min: 1, max: 1000 } as ToolField, 'Reflexão')).toMatch(/<textarea[^>]*aria-label="Reflexão"/);
  });

  it('names nested object fields with their legend text', () => {
    const field = { kind: 'object', fields: [{ key: 'partA', required: true, field: { kind: 'text', min: 1, max: 80 } }] } as unknown as ToolField;
    expect(render(field, undefined, { partA: 'Parte que quer descansar' })).toMatch(/<input[^>]*aria-label="Parte que quer descansar"/);
  });
});
