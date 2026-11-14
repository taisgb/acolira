
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import type { ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import {
  GOAL_VISUALS,
  GoalVisualIcon,
  goalVisual,
} from '../../src/lib/goal-visuals';

import { CareGoalEditor } from '../../src/features/goals/components/CareGoalEditor';

type EditorGoal = ComponentProps<typeof CareGoalEditor>['goal'];

describe('neutral goal symbols', () => {
  it('preserves all persisted identities and neutral accessible names', () => {
    expect(GOAL_VISUALS.map(v => v.id)).toEqual([
      'MEDITATION',
      'SLEEP',
      'ACTIVITY',
      'SELF_CARE',
      'RELATIONSHIPS',
      'STUDIES',
      'OTHER',
    ]);

    expect(GOAL_VISUALS.map(v => v.label)).toEqual([
      'Ícone de flor',
      'Ícone de cama',
      'Ícone de pegadas',
      'Ícone de coração',
      'Ícone de pessoas',
      'Ícone de livro',
      'Ícone de reticências',
    ]);
  });

  it('renders only accessible names and restores every existing selection', () => {
    for (const item of GOAL_VISUALS) {
      const goal = { visual: item.id } as EditorGoal;

      const markup = renderToStaticMarkup(
        createElement(CareGoalEditor, {
          patientId: 'test',
          goal,
          onCancel() {},
          onSaved() {},
        })
      );

      expect(markup).toContain(
        'aria-label="' + item.label + '" aria-pressed="true"'
      );

      expect(markup).not.toContain('title="' + item.label + '"');
      expect(markup).not.toContain('>' + item.label + '<');

      const badge = renderToStaticMarkup(
        createElement(GoalVisualIcon, {
          visual: item.id,
        })
      );

      expect(badge).toContain(item.color);
      expect(badge).toContain(item.background);
      expect(goalVisual(item.id).id).toBe(item.id);
    }
  });

  it('keeps mobile symbol labels and colors identical to web', () => {
    const source = readFileSync(
      new URL('../../../mobile/src/features/goals/model/goal-visuals.tsx', import.meta.url),
      'utf8'
    );

    for (const item of GOAL_VISUALS) {
      const row = source
        .split('\n')
        .find(line => line.includes('id: "' + item.id + '"'));

      expect(row).toContain(item.label);
      expect(row).toContain(item.color);
      expect(row).toContain(item.background);
    }
  });
});
