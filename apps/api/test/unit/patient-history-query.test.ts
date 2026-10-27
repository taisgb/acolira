import {describe,expect,it} from 'vitest';
import {ownRecordHistoryQuery} from '../../src/modules/care/contracts.js';

const emotionId='11111111-1111-4111-8111-111111111111';
describe('Patient emotional history filters',()=>{
  it('preserves pagination without filters',()=>{
    expect(ownRecordHistoryQuery.parse({})).toEqual({limit:30,offset:0});
  });
  it('validates the full filter set and preserves types',()=>{
    expect(ownRecordHistoryQuery.parse({limit:'20',offset:'20',from:'2026-10-01T03:00:00.000Z',emotionId,contextTag:'SLEEP',intensity:'4'})).toEqual({
      limit:20,offset:20,from:'2026-10-01T03:00:00.000Z',emotionId,contextTag:'SLEEP',intensity:4,
    });
  });
  it('rejects invalid context codes, intensity and unknown filters',()=>{
    for(const value of [{contextTag:'UNKNOWN'},{intensity:'0'},{intensity:'6'},{intensity:'3.5'},{emotionId:'invalid'},{from:'2026-10-01'},{patientId:emotionId}]) {
      expect(ownRecordHistoryQuery.safeParse(value).success).toBe(false);
    }
  });
});
