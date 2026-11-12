import { describe, expect, it } from 'vitest';
import { calendarDay, calendarDaysBetween, isValidTimeZone, startOfLocalDayMs, summarizeFocus, type HomeFocusRow } from '../../src/modules/care/home-focus-rules.js';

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

describe('home focus: dias de calendário no fuso local',()=>{
  const SP='America/Sao_Paulo',MAO='America/Manaus',UTC='UTC';
  it('classifica 23h50 e 00h10 locais em dias consecutivos (Brasília)',()=>{
    const at2350=Date.parse('2026-11-10T02:50:00Z'); // 09/11 23:50 em Brasília
    const at0010=Date.parse('2026-11-10T03:10:00Z'); // 10/11 00:10 em Brasília
    expect(calendarDay(at2350,SP)).toBe('2026-11-09');
    expect(calendarDay(at0010,SP)).toBe('2026-11-10');
    expect(calendarDaysBetween(at2350,at0010,SP)).toBe(1);
    expect(calendarDaysBetween(at2350,at0010,UTC)).toBe(0);
  });
  it('mesmo instante em fusos diferentes resulta em dias distintos',()=>{
    const instant=Date.parse('2026-11-10T02:30:00Z');
    expect(calendarDay(instant,UTC)).toBe('2026-11-10');
    expect(calendarDay(instant,SP)).toBe('2026-11-09');
    expect(calendarDay(instant,MAO)).toBe('2026-11-09');
    const later=Date.parse('2026-11-10T03:30:00Z');
    expect(calendarDay(later,SP)).toBe('2026-11-10');
    expect(calendarDay(later,MAO)).toBe('2026-11-09');
  });
  it('registro noturno entre 21h e 23h59 de Brasília não cai no dia seguinte',()=>{
    for(const utc of ['2026-11-11T00:00:00Z','2026-11-11T01:30:00Z','2026-11-11T02:59:00Z'])expect(calendarDay(Date.parse(utc),SP)).toBe('2026-11-10');
    expect(calendarDay(Date.parse('2026-11-11T02:59:00Z'),SP)).toBe('2026-11-10');
  });
  it('início do dia local é a meia-noite do fuso (inclui virada de dia)',()=>{
    expect(startOfLocalDayMs(Date.parse('2026-11-10T02:59:00Z'),SP)).toBe(Date.parse('2026-11-09T03:00:00Z'));
    expect(startOfLocalDayMs(Date.parse('2026-11-10T03:00:00Z'),SP)).toBe(Date.parse('2026-11-10T03:00:00Z'));
    expect(startOfLocalDayMs(Date.parse('2026-11-10T03:00:00Z'),MAO)).toBe(Date.parse('2026-11-09T04:00:00Z'));
    expect(startOfLocalDayMs(Date.parse('2026-11-10T12:00:00Z'),UTC,-7)).toBe(Date.parse('2026-11-03T00:00:00Z'));
  });
  it('valida fusos IANA',()=>{
    expect(isValidTimeZone('America/Sao_Paulo')).toBe(true);
    expect(isValidTimeZone('Nao/Existe')).toBe(false);
  });
  const nowMs=Date.parse('2026-11-10T15:00:00Z'); // 12h em Brasília
  const todayStart=startOfLocalDayMs(nowMs,SP);
  const base=(overrides:Partial<HomeFocusRow>={})=>row({history_access_from:new Date(todayStart-50*86400000).toISOString(),started_at:new Date(todayStart-50*86400000).toISOString(),...overrides});
  it('paciente com registro às 22h de ontem (Brasília) e atividade hoje não é inativo',()=>{
    const result=summarizeFocus([base({last_seven_days:'0',last_record_at:new Date(nowMs-3600000).toISOString()})],'INSIGHTS',true,todayStart,SP);
    expect(result.inactive.count).toBe(0);
  });
  it('registro às 22h de Brasília há 7 dias conta como dia dentro da janela (não vira inativo por UTC)',()=>{
    // O banco já conta last_seven_days no fuso local: 1 dia ativo na janela impede inatividade.
    const result=summarizeFocus([base({last_seven_days:'1',last_record_at:new Date(todayStart-7*86400000+22*3600000).toISOString()})],'INSIGHTS',true,todayStart,SP);
    expect(result.inactive.count).toBe(0);
  });
  it('limite exato de 7 dias: elegibilidade pelo início do dia local',()=>{
    const exact=new Date(startOfLocalDayMs(nowMs,SP,-7)).toISOString();
    const justAfter=new Date(startOfLocalDayMs(nowMs,SP,-7)+60000).toISOString();
    const at=(since:string)=>summarizeFocus([base({started_at:since,history_access_from:since,previous_days:'0',current_days:'0',last_seven_days:'0',last_record_at:null})],'INSIGHTS',true,todayStart,SP);
    expect(at(exact).inactive.count).toBe(1);
    expect(at(justAfter).inactive.count).toBe(0);
  });
  it('limite exato de 28 dias para comparar frequência',()=>{
    const exact=new Date(startOfLocalDayMs(nowMs,SP,-28)).toISOString();
    const justAfter=new Date(startOfLocalDayMs(nowMs,SP,-28)+60000).toISOString();
    const at=(since:string)=>summarizeFocus([base({started_at:since,history_access_from:since})],'INSIGHTS',true,todayStart,SP);
    expect(at(exact).frequency.count).toBe(1);
    expect(at(justAfter).frequency.count).toBe(0);
  });
  it('ausência de registros não é tratada como piora de frequência',()=>{
    const result=summarizeFocus([base({last_seven_days:'0',current_days:'0',last_record_at:null})],'INSIGHTS',true,todayStart,SP);
    expect(result.frequency.count).toBe(0);
    expect(result.inactive.count).toBe(1);
  });
});
