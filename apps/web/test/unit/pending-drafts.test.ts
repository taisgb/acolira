import { afterEach, expect, it } from 'vitest';
import { clearPendingSessionDrafts, createPendingDraftScope } from '../../src/features/patient/tools/pendingDrafts';
afterEach(clearPendingSessionDrafts);

it('preserves edits across navigation within the current account', () => {
  createPendingDraftScope().set('session', { answer: 'synthetic draft' });
  expect(createPendingDraftScope().get('session')).toEqual({ answer: 'synthetic draft' });
});

it('discards late clinical draft writes after logout or account switch', async () => {
  const previous = createPendingDraftScope();
  previous.set('session', { answer: 'synthetic old account' });
  let release!: () => void;
  const lateSave = new Promise<void>(resolve => { release = resolve; }).then(() => previous.set('session', { answer: 'synthetic late edit' }));
  clearPendingSessionDrafts();
  const current = createPendingDraftScope();
  expect(current.get('session')).toBeUndefined();
  release(); await lateSave;
  expect(current.get('session')).toBeUndefined();
  expect(previous.get('session')).toBeUndefined();
});

it('prevents stale completion from deleting the new account draft', () => {
  const previous = createPendingDraftScope();
  clearPendingSessionDrafts();
  const current = createPendingDraftScope();
  current.set('session', { answer: 'synthetic new account' });
  previous.delete('session');
  previous.set('session', { answer: 'synthetic old account' });
  expect(current.get('session')).toEqual({ answer: 'synthetic new account' });
  current.delete('session');
  expect(current.get('session')).toBeUndefined();
});
