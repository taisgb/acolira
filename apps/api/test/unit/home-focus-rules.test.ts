import { describe, expect, it } from 'vitest';
import { summarizeFocus, type HomeFocusRow } from '../../src/modules/care/home-focus-rules.js';

const today=Date.parse('2026-11-10T00:00:00.000Z');
const from=(days:number)=>new Date(today-days*86400000).toISOString();
const row=(overrides:Partial<HomeFocusRow>={}):HomeFocusRow=>({
  patient_id:'01996c00-0000-7000-8000-000000000001',display_name:'Pessoa',
  history_access_from:from(50),started_at:from(50),
  previous_days:'10',current_days:'4',last_seven_days:'2',last_record_at:from(2),...overrides,
});
describe('home focus: descriptive and consent-window safe',()=>{
  it('never emits analytics for BASIC even when given clinical candidates',()=>{
    const result=summarizeFocus([row()], 'BASIC', true, today);
    expect(result.inactive.count).toBe(0);
    expect(result.frequency.count).toBe(0);
    expect(result.comparison).toBeNull();
    expect(result.goalsAvailable).toBe(true);
  });
  it('detects frequency changes only after 28 complete days of visible history',()=>{
    const valid=summarizeFocus([row()], 'INSIGHTS', true,today);
    expect(valid.frequency.count).toBe(1);
    expect(valid.comparison).toBeNull();
    const partial=summarizeFocus([row({history_access_from:from(20)})], 'INSIGHTS',true,today);
    expect(partial.frequency.count).toBe(0);
  });
  it('treats seven days without activity as absence, not frequency deterioration',()=>{
    const result=summarizeFocus([row({current_days:'3',last_seven_days:'0',last_record_at:from(9)})],'ADVANCED',true,today);
    expect(result.inactive.count).toBe(1);
    expect(result.frequency.count).toBe(0);
  });
  it('does not mark a new relationship as inactive',()=>{
    const result=summarizeFocus([row({started_at:from(3),current_days:'0',last_seven_days:'0'})],'INSIGHTS',true,today);
    expect(result.inactive.count).toBe(0);
  });
  it('requires minimum absolute and relative difference',()=>{
    const result=summarizeFocus([row({previous_days:'4',current_days:'3',last_seven_days:'1'})],'INSIGHTS',true,today);
    expect(result.frequency.count).toBe(0);
  });
  it('counts recent records made today and does not flag the patient as inactive',()=>{
    const result = summarizeFocus([row({last_seven_days:'0',last_record_at:new Date(today+3600000).toISOString()})], 'ADVANCED',true,today);
    expect(result.inactive.count).toBe(0);
    expect(result.coverage).toEqual({totalPatients:1,eligiblePatients:1,recentPatients:1});
  });
  it('shows last accessible record date and tracks coverage without claiming all patients are current',()=>{
    const result = summarizeFocus([
      row({patient_id:'01996c00-0000-7000-8000-000000000001',last_seven_days:'0',last_record_at:from(9)}),
      row({patient_id:'01996c00-0000-7000-8000-000000000002',last_seven_days:'0',last_record_at:from(7),started_at:from(2)}),
    ],'INSIGHTS',true,today);
    expect(result.inactive.count).toBe(1);
    expect(result.inactive.patients[0]?.lastRecordAt).toBe(from(9));
    expect(result.coverage).toEqual({totalPatients:2,eligiblePatients:1,recentPatients:0});
  });
  it('exposes only bounded aggregate percentages for ADVANCED',()=>{
    const result=summarizeFocus([row()],'ADVANCED',true,today);
    expect(result.comparison).toEqual({eligiblePatients:1,previousDays:10,currentDays:4,previousRate:71,currentRate:29});
    expect(JSON.stringify(result)).not.toContain('context');
    expect(JSON.stringify(result)).not.toContain('note');
  });
});
