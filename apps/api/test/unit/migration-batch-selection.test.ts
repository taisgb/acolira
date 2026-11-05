import { describe, expect, it } from 'vitest';
import { selectPendingMigrations } from '../../src/infrastructure/database/migrate.js';

const emotion='0046_emotion_affection_reorganization.up.sql';
const audio='0047_audio_aac_m4a.up.sql';

describe('release migration batch isolation', () => {
  it('preserves strict behaviour for every existing caller', () => {
    expect(selectPendingMigrations([emotion], [emotion])).toEqual([emotion]);
    expect(() => selectPendingMigrations([emotion, audio], [emotion])).toThrow('Unexpected pending migrations');
    expect(selectPendingMigrations([emotion, audio])).toEqual([emotion, audio]);
  });
  it('allows only the explicitly approved leading migration', () => {
    expect(selectPendingMigrations([emotion, audio], [emotion], {allowedLaterPending:[audio]})).toEqual([emotion]);
    expect(selectPendingMigrations([emotion], [emotion], {allowedLaterPending:[audio]})).toEqual([emotion]);
  });
  it('rejects unapproved, missing, or non-contiguous migration prefixes', () => {
    expect(() => selectPendingMigrations([audio, emotion], [emotion], {allowedLaterPending:[audio]})).toThrow();
    expect(() => selectPendingMigrations([audio], [emotion], {allowedLaterPending:[audio]})).toThrow();
    expect(() => selectPendingMigrations([], [emotion], {allowedLaterPending:[audio]})).toThrow();
    expect(() => selectPendingMigrations([emotion, audio], undefined, {allowedLaterPending:[audio]})).toThrow();
    expect(() => selectPendingMigrations([emotion, audio], [], {allowedLaterPending:[audio]})).toThrow();
    expect(() => selectPendingMigrations([emotion, audio, '0048_unknown.up.sql'], [emotion], {allowedLaterPending:[audio]})).toThrow();
    expect(() => selectPendingMigrations([emotion, '0048_unknown.up.sql'], [emotion], {allowedLaterPending:[audio]})).toThrow();
  });
});
