import { EmotionGlyph } from '../../src/components/emotion-glyph';
import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import faces from '../../../../packages/emotion-faces/faces.json';
import { EmotionFace } from '../../src/components/emotion-face';
import { EmotionExplanation } from '../../src/components/emotion-explanation';

describe('shared emotional facial microanimations', () => {
  it('preserves the twelve historical faces and adds a distinct affection face', () => {
    expect(Object.keys(faces)).toHaveLength(13);
    expect(new Set(Object.values(faces).map(face => `${face.eyes}|${face.brows}|${face.mouth}`)).size).toBe(13);
    for (const face of Object.values(faces)) {
      expect(face.animated.brows).not.toBe(face.brows);
      expect(face.animated.eyes).not.toBe(face.eyes);
      expect(face.animated.mouth).not.toBe(face.mouth);
    }
  });
  it('animates only the selected face and keeps the illustration decorative', () => {
    const still = renderToStaticMarkup(createElement(EmotionFace, { code: 'JOY' }));
    const selected = renderToStaticMarkup(createElement(EmotionFace, { code: 'JOY', selected: true }));
    expect(still).not.toContain('is-selected');
    expect(selected).toContain('is-selected');
    expect(selected).toContain('aria-hidden="true"');
    expect(selected).not.toContain('face-brows');
    const anxious = renderToStaticMarkup(createElement(EmotionFace, { code: 'ANXIETY', selected: true }));
    expect(anxious).toContain('face-brows');
    expect(selected).toContain('face-eyes');
    expect(selected).toContain('face-mouth');
    expect(selected).toContain('M19 36 Q28 43 37 36');
  });
  it('renders compact short explanation and optional details trigger', () => {
    const markup = renderToStaticMarkup(createElement(EmotionExplanation, {
      faceCode: 'JOY',
      definition: { kind: 'MAIN_EMOTION', emotionId: 'example', variantId: null, name: 'Alegria',
        shortDescription: 'Sentir algo bom.', expandedDescription: 'Uma experiência agradável.',
        everydayExample: 'Rir com amigos.', reflectionPrompt: 'O que ajudou?', differentiation: 'Não é apenas satisfação.' },
    }));
    expect(markup).toContain('emotion-preview');
    expect(markup).toContain('Entender melhor');
    expect(markup).not.toContain('emotion-detail-dialog');
    expect(markup).not.toContain('emotion-explanation-details');
  });
});

it('uses the official static face for every history and dashboard glyph', () => {
  for (const code of Object.keys(faces)) {
    const markup = renderToStaticMarkup(createElement(EmotionGlyph, {code}));
    expect(markup).toContain('face-eyes');
    expect(markup).toContain('face-mouth');
    expect(markup).toContain('M5 46 V28');
    expect(markup).not.toContain('is-selected');
    expect(markup).not.toContain('lucide');
  }
});
