import { describe, expect, it } from 'vitest';
import { calendarDay, localWallMs, startOfCalendarDayMs, startOfLocalDayMs, summarizeFocus, type HomeFocusRow } from '../../src/modules/care/home-focus-rules.js';
import { calculate, period } from '../../src/modules/analytics/calculations.js';
import { isIanaTimeZoneName } from '../../src/modules/users/time-zone.js';

const SP='America/Sao_Paulo',MAO='America/Manaus',NOR='America/Noronha',LIS='Europe/Lisbon',UTC='UTC';
describe('dia de calendário por fuso',()=>{
  it('meia-noite exata e instantes vizinhos',()=>{
    expect(calendarDay('2026-11-10T03:00:00Z',SP)).toBe('2026-11-10');
    expect(calendarDay('2026-11-10T02:59:59Z',SP)).toBe('2026-11-09');
    expect(calendarDay('2026-11-10T00:00:00Z',UTC)).toBe('2026-11-10');
  });
  it('23h50 e 00h10 locais caem em dias diferentes',()=>{
    expect(calendarDay('2026-11-10T02:50:00Z',SP)).toBe('2026-11-09'); // 23h50 em Brasília
    expect(calendarDay('2026-11-10T03:10:00Z',SP)).toBe('2026-11-10'); // 00h10 em Brasília
    expect(calendarDay('2026-11-10T03:50:00Z',MAO)).toBe('2026-11-09'); // 23h50 em Manaus
    expect(calendarDay('2026-11-10T04:10:00Z',MAO)).toBe('2026-11-10'); // 00h10 em Manaus
  });
  it('mesmo instante em cinco fusos',()=>{
    const at='2026-11-10T01:30:00Z';
    expect(calendarDay(at,SP)).toBe('2026-11-09');
    expect(calendarDay(at,MAO)).toBe('2026-11-09');
    expect(calendarDay(at,NOR)).toBe('2026-11-09');
    expect(calendarDay(at,LIS)).toBe('2026-11-10');
    expect(calendarDay(at,UTC)).toBe('2026-11-10');
    const early='2026-11-10T02:30:00Z'; // Noronha (UTC-2) já virou o dia; São Paulo (UTC-3) ainda não
    expect(calendarDay(early,NOR)).toBe('2026-11-10');
    expect(calendarDay(early,SP)).toBe('2026-11-09');
  });
});

describe('indicadores com "hoje" por paciente',()=>{
  const nowMs=Date.parse('2026-11-10T03:30:00Z'); // 00h30 do dia 10 em São Paulo; 23h30 do dia 09 em Manaus
  const since=(zone:string)=>new Date(startOfLocalDayMs(nowMs,zone,-50)).toISOString();
  const row=(zone:string,o:Partial<HomeFocusRow>={}):HomeFocusRow=>({
    patient_id:'01996c00-0000-7000-8000-000000000001',display_name:'Pessoa',history_access_from:since(zone),started_at:since(zone),
    previous_days:'10',current_days:'4',last_seven_days:'2',last_record_at:new Date(nowMs-3600000).toISOString(),time_zone:zone,...o,
  });
  const run=(rows:HomeFocusRow[])=>summarizeFocus(rows,'INSIGHTS',true,startOfLocalDayMs(nowMs,SP),SP,nowMs);
  it('o "hoje" de Manaus difere do de São Paulo',()=>{
    expect(startOfLocalDayMs(nowMs,SP)).toBe(Date.parse('2026-11-10T03:00:00Z'));
    expect(startOfLocalDayMs(nowMs,MAO)).toBe(Date.parse('2026-11-09T04:00:00Z'));
  });
  it('paciente ativo hoje (dia local) não aparece como inativo, em qualquer fuso',()=>{
    for(const zone of [SP,MAO,NOR,LIS,UTC]){
      const r=run([row(zone,{last_seven_days:'0',has_record_today:true})]);
      expect(r.inactive.count,zone).toBe(0);
    }
  });
  it('sem registro hoje nem na janela é inativo, e a decisão usa o dia do paciente',()=>{
    expect(run([row(MAO,{last_seven_days:'0',has_record_today:false,last_record_at:null})]).inactive.count).toBe(1);
  });
  it('limite de 7 dias é por paciente: mesma data de início, resultados distintos entre fusos',()=>{
    // Início = 00h de São Paulo de 7 dias atrás: em SP são exatamente 7 dias (elegível); para o paciente de Manaus (ainda dia 09/11) ainda não completou 7 dias locais.
    const started=new Date(startOfLocalDayMs(nowMs,SP,-7)).toISOString();
    const at=(zone:string)=>run([row(zone,{started_at:started,history_access_from:started,last_seven_days:'0',has_record_today:false,previous_days:'0',current_days:'0',last_record_at:null})]).inactive.count;
    expect(at(SP)).toBe(1);
    expect(at(MAO)).toBe(0);
  });
  it('limite exato de 28 dias por paciente',()=>{
    for(const zone of [SP,MAO,LIS]){
      const exact=new Date(startOfLocalDayMs(nowMs,zone,-28)).toISOString(),after=new Date(startOfLocalDayMs(nowMs,zone,-28)+60000).toISOString();
      const at=(s:string)=>run([row(zone,{started_at:s,history_access_from:s})]).frequency.count;
      expect(at(exact),zone).toBe(1);expect(at(after),zone).toBe(0);
    }
  });
  it('ausência de registros continua sem ser tratada como piora',()=>{
    const r=run([row(MAO,{last_seven_days:'0',current_days:'0',has_record_today:false,last_record_at:null})]);
    expect(r.frequency.count).toBe(0);
  });
  it('o fuso do paciente não aparece no payload',()=>{
    const r=run([row(MAO,{last_seven_days:'0',has_record_today:false,last_record_at:null})]);
    expect(JSON.stringify(r)).not.toMatch(/Manaus|time_zone|timeZone/);
  });
});

describe('validação estrita de nome IANA',()=>{
  it.each(['America/Sao_Paulo','America/Manaus','Europe/Lisbon','UTC','America/Argentina/Buenos_Aires'])('aceita %s',z=>expect(isIanaTimeZoneName(z)).toBe(true));
  it.each(['BRT','-03:00','-03','UTC-3','UTC+03:00','GMT','EST','Etc/GMT+3','Mars/Olympus','america/sao_paulo','','a'.repeat(65)])('rejeita %s',z=>expect(isIanaTimeZoneName(z)).toBe(false));
});

describe('indicadores no calendário local (janelas e relógio de parede)',()=>{
  it.each([SP,MAO,NOR,LIS,UTC])('23h30 e 00h30 locais em %s: dias vizinhos, mesma hora local',zone=>{
    const day=(d:string,hh:number,mm:number)=>new Date(startOfCalendarDayMs(d,zone)+(hh*60+mm)*60000);
    expect(calendarDay(day('2026-09-10',23,30),zone)).toBe('2026-09-10');
    expect(calendarDay(day('2026-09-11',0,30),zone)).toBe('2026-09-11');
    expect(new Date(localWallMs(day('2026-09-10',23,30).getTime(),zone)).toISOString()).toBe('2026-09-10T23:30:00.000Z');
  });
  it('21h de Brasília: relógio de parede 21h (e não 0h UTC)',()=>{
    const instant=Date.parse('2026-09-11T00:00:00Z');
    expect(new Date(localWallMs(instant,SP)).getUTCHours()).toBe(21);
    expect(new Date(localWallMs(instant,SP)).getUTCDay()).toBe(4);
    expect(new Date(instant).getUTCHours()).toBe(0);
  });
  it('period: limite superior é o maior entre amanhã em UTC e amanhã no fuso do paciente',()=>{
    const now=Date.parse('2026-09-10T22:00:00Z'); // Kiritimati já está em 11/09 12h; Pago_Pago em 10/09 11h
    expect(()=>period({from:'2026-09-01',to:'2026-09-12'},false,now,'Pacific/Kiritimati')).not.toThrow(); // amanhã local = 12/09
    expect(()=>period({from:'2026-09-01',to:'2026-09-11'},false,now,'Pacific/Pago_Pago')).not.toThrow(); // app antigo: amanhã em UTC
    expect(()=>period({from:'2026-09-01',to:'2026-09-12'},false,now,'Pacific/Pago_Pago')).toThrow();
    expect(()=>period({from:'2026-09-01',to:'2026-09-13'},false,now,'Pacific/Kiritimati')).toThrow();
  });
  it('calculate devolve o marcador PATIENT_LOCAL, sem nome de fuso',()=>{
    const range=period({from:'2026-09-01',to:'2026-09-08'},false,Date.parse('2026-09-10T12:00:00Z'),SP);
    const view=calculate('p','r','2020-01-01T00:00:00.000Z',[],range,false,Date.parse('2026-09-10T09:00:00Z'));
    expect(view.window.timezone).toBe('PATIENT_LOCAL');
  });
});
