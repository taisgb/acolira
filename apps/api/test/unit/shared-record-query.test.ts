import {describe,expect,it} from 'vitest';
import {sharedRecordQuery} from '../../src/modules/care/contracts.js';

const emotionId = '11111111-1111-4111-8111-111111111111';

describe('Professional emotional record timeline filters', () => {
  it('preserves default pagination without filters', () => {
    expect(sharedRecordQuery.parse({})).toEqual({limit:30,offset:0});
  });
  it('accepts an ISO-8601 cutoff and a UUID emotion filter', () => {
    expect(sharedRecordQuery.parse({limit:'21',offset:'0',from:'2026-10-01T03:00:00.000Z',emotionId})).toEqual({
      limit:21,offset:0,from:'2026-10-01T03:00:00.000Z',emotionId,
    });
  });
  it('rejects invalid filters and extra query parameters', () => {
    expect(sharedRecordQuery.safeParse({emotionId:'invalid'}).success).toBe(false);
    expect(sharedRecordQuery.safeParse({from:'2026-10-01'}).success).toBe(false);
    expect(sharedRecordQuery.safeParse({patientId:emotionId}).success).toBe(false);
  });
});
