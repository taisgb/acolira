import {describe,expect,it} from 'vitest';
import {goalCheckin,goalInput,goalObservation,goalMeasurementObservation} from '../../src/modules/goals/contracts.js';
const base={title:'Meditar',measurement:'Praticar 3 vezes na semana',unit:'',baseline:null,target:null};
describe('daily care goal check-in contracts',()=>{
 it('validates weekly frequency without numeric counters',()=>{
  expect(goalInput.safeParse({...base,trackingType:'FREQUENCY',frequencyTarget:3}).success).toBe(true);
  expect(goalInput.safeParse({...base,trackingType:'FREQUENCY'}).success).toBe(false);
  expect(goalInput.safeParse({...base,trackingType:'FREQUENCY',frequencyTarget:8}).success).toBe(false);
  expect(goalInput.safeParse({...base,trackingType:'FREQUENCY',unit:'dias'}).success).toBe(false);
 });
 it('accepts action and behavioural goals without clinical scores',()=>{
  expect(goalInput.safeParse({...base,trackingType:'ACTION'}).success).toBe(true);
  expect(goalInput.safeParse({...base,trackingType:'BEHAVIORAL'}).success).toBe(true);
  expect(goalInput.safeParse({...base,trackingType:'ACTION',frequencyTarget:4}).success).toBe(false);
 });
 it('validates a dated outcome and never allows foreign owner ids',()=>{
  expect(goalCheckin.safeParse({date:'2026-10-19',timeZone:'America/Bahia',outcome:'DONE'}).success).toBe(true);
  expect(goalCheckin.safeParse({date:'2026-10-19',timeZone:'America/Bahia',outcome:'DONE',patientId:'other'}).success).toBe(false);
  expect(goalCheckin.safeParse({date:'2026-10-19',timeZone:'America/Bahia',outcome:'DONE',note:'x'.repeat(501)}).success).toBe(false);
  expect(goalMeasurementObservation.safeParse({kind:'CHECKIN',date:'2026-10-19',outcome:'DONE'}).success).toBe(false);
  expect(goalObservation.safeParse({kind:'CHECKIN',date:'2026-10-19',outcome:'PARTIAL',note:null}).success).toBe(true);
 });
});
