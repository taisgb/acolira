import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Signed audio URLs return 410 whenever audio is encrypted at rest (required in staging/production),
// so patient playback must use the authenticated streaming route, like the professional screen.
test('patient session audio playback streams through the authenticated API', () => {
  const screen = readFileSync(new URL('../src/features/patient/session-notes/screens/PatientSessionItemsScreen.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(screen, /audio-url/);
  assert.match(screen, /apiAudioBytes\(`\/session-items\/\$\{id\}\/audio`\)/);
});
