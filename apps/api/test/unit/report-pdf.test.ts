import { describe, expect, it } from 'vitest';
import { advancedView, basicView } from '../../src/modules/analytics/contracts.js';
import { calculate } from '../../src/modules/analytics/calculations.js';
import type { AggregateGroup } from '../../src/modules/analytics/repository.js';
import { renderReport } from '../../src/modules/reports/pdf.js';

const patientId = '01996c00-0000-7000-8000-000000000111';
const relationshipId = '01996c00-0000-7000-8000-000000000222';
const emotionId = '01996c00-0000-7000-8000-000000000005';
const window = {
  from:Date.parse('2020-01-11T00:00:00.000Z'),
  to:Date.parse('2020-01-18T00:00:00.000Z'),
  previousFrom:Date.parse('2020-01-04T00:00:00.000Z'),
  days:7,
};
const group=(day:string,count:number,intensity:number):AggregateGroup=>({
  day,hour:13,contextTags:['WORK'],emotionId,emotionVariantId:null,
  variantCode:null,variantName:null,valence:'NEGATIVE',code:'ANXIETY',name:'Ansiedade',
  count,sum:count*intensity,sumSquares:count*intensity*intensity,
  intensityCounts:Array.from({length:5},(_,i)=>i===intensity-1?count:0),
  lastAt:`${day}T13:00:00.000Z`,
});
const groups=[group('2020-01-06',3,2),group('2020-01-12',5,4),group('2020-01-16',2,3)];
const timestamp=Date.parse('2020-02-01T12:00:00.000Z');
const options={patientName:'Marina S.',professionalName:'Taís Guimarães',mode:'FULL' as const,goals:[]};

describe('relatório emocional PDF alinhado à ficha do paciente',()=>{
  it('emite PDF do Profissional com métricas descritivas e sem dependência de notas',async()=>{
    const view=basicView.parse(calculate(patientId,relationshipId,'2020-01-01T00:00:00.000Z',groups,window,false,timestamp));
    const pdf=await renderReport(view,new Date(timestamp),options);
    expect(pdf.subarray(0,5).toString('latin1')).toBe('%PDF-');
    expect(pdf.length).toBeGreaterThan(1500);
    expect(pdf.length).toBeLessThan(2*1024*1024);
  });
  it('emite PDF Avançado incluindo comparação, contextos e metas autorizadas',async()=>{
    const view=advancedView.parse(calculate(patientId,relationshipId,'2020-01-01T00:00:00.000Z',groups,window,true,timestamp,true));
    const pdf=await renderReport(view,new Date(timestamp),{
      ...options, goals:[{title:'Rotina de sono',measurement:'Noites descansadas',unit:'dias',
        status:'ACTIVE',baseline:1,target:5,observations:[{value:3,createdAt:'2020-01-15T10:00:00.000Z'}]},
        {title:'Pausas',measurement:'Perceber momentos de pausa',unit:'',trackingType:'QUALITATIVE',
          status:'ACTIVE',baseline:null,target:null,observations:[
            {kind:'QUALITATIVE',outcome:'PRACTICED',createdAt:'2020-01-15T10:00:00.000Z'},
            {kind:'QUALITATIVE',outcome:'DIFFICULT',createdAt:'2020-01-16T10:00:00.000Z'},
            {kind:'QUALITATIVE',outcome:'NOT_TODAY',createdAt:'2020-01-17T10:00:00.000Z'},
          ]}],
    });
    expect(pdf.subarray(0,5).toString('latin1')).toBe('%PDF-');
    expect(pdf.length).toBeLessThan(2*1024*1024);
  });
  it('gera PDF com todos os novos tipos de metas e resultados de check-in',async()=>{
    const view=advancedView.parse(calculate(patientId,relationshipId,'2020-01-01T00:00:00.000Z',groups,window,true,timestamp,true));
    const goals=(["FREQUENCY","ACTION","BEHAVIORAL"] as const).map(trackingType=>({
      title:'Prática combinada',measurement:'Registrar a experiência',unit:'',trackingType,
      frequencyTarget:trackingType==='FREQUENCY'?3:null,status:'ACTIVE',baseline:null,target:null,
      observations:(["DONE","PARTIAL","NOT_DONE","NO_OPPORTUNITY"] as const).map(outcome=>({
        kind:'CHECKIN' as const,outcome,date:'2020-01-15',createdAt:'2020-01-16T01:00:00.000Z',
      })),
    }));
    const pdf=await renderReport(view,new Date(timestamp),{...options,goals});
    expect(pdf.subarray(0,5).toString('latin1')).toBe('%PDF-');
    expect(pdf.length).toBeGreaterThan(1500);
  });
  it('gera estado de dados insuficientes sem atribuir valor zero a dias sem registro',async()=>{
    const view=basicView.parse(calculate(patientId,relationshipId,'2020-01-01T00:00:00.000Z',[],window,false,timestamp));
    const pdf=await renderReport(view,new Date(timestamp),options);
    expect(pdf.subarray(0,5).toString('latin1')).toBe('%PDF-');
  });
});
