import PDFDocument from 'pdfkit';
import type { z } from 'zod';
import type { advancedView,basicView } from '../analytics/contracts.js';
import { AppError } from '../../shared/errors.js';

export type ReportView=z.infer<typeof basicView>|z.infer<typeof advancedView>;
const number=(value:number|null)=>value===null?'Dados insuficientes':value.toLocaleString('pt-BR',{maximumFractionDigits:4});
const day=(value:string)=>value.slice(0,10).split('-').reverse().join('/');
// Labels come from catalog metadata, never patient-entered content. Bound pathological
// metadata and replace unsupported control/glyph characters in the standard PDF font.
const label=(value:string|null)=>value===null?'Sem classificação':value.replace(/[^\x20-\x7e\xa0-\xff]/g,'?').slice(0,100);
const status={COMPARABLE:'Comparável',PARTIAL_HISTORY:'Histórico parcialmente autorizado',INCOMPLETE_PERIOD:'Período ainda em andamento',INSUFFICIENT_DATA:'Dados insuficientes'} as const;
const coverage={AVAILABLE:'Disponível',PARTIAL_HISTORY:'Histórico parcial',OUTSIDE_SHARED_HISTORY:'Fora do histórico autorizado',IN_PROGRESS:'Em andamento'} as const;

export function renderReport(view:ReportView,generatedAt=new Date(),options:{patientName?:string;professionalName?:string;mode:'FULL'|'SESSION';goals:{title:string;measurement:string;unit:string;status:string;baseline:number|null;target:number|null;observations:{value:number;createdAt:string}[]}[]}={mode:'FULL',goals:[]}):Promise<Buffer>{
 return new Promise((resolve,reject)=>{
  const doc=new PDFDocument({size:'A4',margin:48,bufferPages:true,compress:true,
   info:{Title:'Acolira - Acompanhamento emocional',Author:'Acolira',Subject:'Resumo descritivo de registros autorizados',CreationDate:generatedAt}});
  const chunks:Buffer[]=[];let bytes=0;
  doc.on('data',(chunk:Buffer)=>{bytes+=chunk.length;if(bytes>2*1024*1024){doc.destroy(new AppError('REPORT_SIZE_EXCEEDED',503));return;}chunks.push(chunk);});
  doc.on('error',reject);doc.on('end',()=>resolve(Buffer.concat(chunks)));
  let y=48;
  const bottom=doc.page.height-65,width=doc.page.width-96;
  function page(){doc.addPage();y=48;}
  function room(height:number){if(y+height>bottom)page();}
  function text(value:string,size=10,color='#354940'){
   doc.font('Helvetica').fontSize(size);const height=doc.heightOfString(value,{width,lineGap:3});room(height+8);
   doc.fillColor(color).text(value,48,y,{width,lineGap:3});y+=height+8;
  }
  function heading(value:string){room(68);y+=10;doc.font('Helvetica-Bold').fontSize(14).fillColor('#234f43').text(value,48,y,{width});y+=25;}
  function table(headers:string[],rows:string[][],fractions:number[]){
   const widths=fractions.map(f=>f*width);
   const draw=(cells:string[],header=false)=>{
    doc.font(header?'Helvetica-Bold':'Helvetica').fontSize(9);
    const height=Math.max(...cells.map((v,i)=>doc.heightOfString(v,{width:widths[i]!-12,lineGap:2})))+14;
    if(y+height>bottom){page();if(!header)draw(headers,true);}
    if(header)doc.rect(48,y,width,height).fill('#e8f0ec');
    let x=48;doc.fillColor('#253e35');
    for(const [i,value] of cells.entries()){doc.font(header?'Helvetica-Bold':'Helvetica').fontSize(9).text(value,x+6,y+7,{width:widths[i]!-12,lineGap:2});x+=widths[i]!;}
    doc.moveTo(48,y+height).lineTo(48+width,y+height).strokeColor('#dbe4df').lineWidth(0.5).stroke();y+=height;
   };
   draw(headers,true);for(const row of rows)draw(row);y+=12;
  }
  try {
   text('ACOLIRA',12,'#52786b');text(options.mode==='SESSION'?'Preparação da sessão':'Acompanhamento emocional',24,'#234f43');
   text('Relatório descritivo de registros. Não constitui diagnóstico, laudo ou recomendação terapêutica.',10);
   text(`Paciente: ${label(options.patientName??view.patientId)}`,10);if(options.professionalName)text(`Profissional: ${label(options.professionalName)}`,10);text(`Vínculo: ${view.relationshipId}`,9);
   text(`Período: ${day(view.window.from)} (inclusive) a ${day(view.window.to)} (exclusive). Fuso: UTC.`,10);
   text(`Gerado em ${generatedAt.toISOString()} | Intensidade informada: escala de 1 a 5.`,9);
   if(!view.window.historyComplete)text(`Histórico parcialmente autorizado. Início efetivo: ${view.window.effectiveFrom??'sem intervalo autorizado neste período'}.`,10);
   if(!view.window.periodComplete)text('O período solicitado ainda está em andamento; seus totais podem mudar.',10);
   heading('Resumo do período');
   if(view.summary.dataStatus==='INSUFFICIENT_DATA')text('Dados insuficientes: não há registros acessíveis neste período.');
   table(['Registros','Dias com registro','Intensidade média'],[[number(view.summary.recordCount),number(view.summary.daysWithRecords),number(view.summary.meanIntensity)]],[0.25,0.3,0.45]);
   if(options.mode==='FULL'){
   heading('Distribuição das emoções');
   if(view.summary.frequencies.length)table(['Emoção','Registros','Frequência (%)','Intensidade média'],view.summary.frequencies.map(f=>[label(f.name),number(f.count),number(f.percentage),number(f.meanIntensity)]),[0.34,0.15,0.23,0.28]);
   else text('Dados insuficientes para distribuição.');
   if('taxonomy' in view){
    heading('Variabilidade e comparação temporal');
    text(`Desvio-padrão populacional da intensidade: ${number(view.variability.intensityStandardDeviation)}. Mínimo: 2 registros.`);
    text(`Período anterior: ${day(view.previous.window.from)} a ${day(view.previous.window.to)} (fim exclusivo, UTC). Registros: ${number(view.previous.summary.recordCount)}; intensidade média: ${number(view.previous.summary.meanIntensity)}.`);
    text(`Comparação: ${status[view.comparison.status]}.`);
    if(view.comparison.status==='COMPARABLE'){
     text(`Diferença de registros: ${number(view.comparison.recordCountDelta)}. Diferença de intensidade média: ${number(view.comparison.meanIntensityDelta)}.`);
     table(['Emoção','Mudança de participação (p.p.)'],view.comparison.emotionShareChanges.map(f=>[label(view.summary.frequencies.find(e=>e.emotionId===f.emotionId)?.name??view.previous.summary.frequencies.find(e=>e.emotionId===f.emotionId)?.name??null),number(f.percentagePointDelta)]),[0.6,0.4]);
    }
    heading('Distribuição por valência');
    text('Valência é uma classificação do catálogo; não é uma avaliação da saúde mental.');
    if(view.taxonomy.dataStatus==='PARTIAL_CLASSIFICATION')text('Classificação parcial: alguns metadados do catálogo estão indisponíveis.');
    table(['Valência','Registros','Frequência (%)','Intensidade média'],view.taxonomy.valenceDistribution.map(v=>[{POSITIVE:'Positiva',NEGATIVE:'Negativa',UNCLASSIFIED:'Sem classificação'}[v.valence],number(v.recordCount),number(v.percentage),number(v.meanIntensity)]),[0.3,0.16,0.24,0.3]);
    heading('Variações das emoções');
    text(`Registros sem variação selecionada: ${number(view.taxonomy.withoutVariantCount)}.`);
    if(view.taxonomy.variantFrequencies.length)table(['Emoção / variação','Registros','% total','% na emoção','Média'],view.taxonomy.variantFrequencies.map(v=>[`${label(v.emotionName)} / ${label(v.name)}`,number(v.recordCount),number(v.percentageOfRecords),number(v.percentageWithinEmotion),number(v.meanIntensity)]),[0.4,0.13,0.14,0.16,0.17]);
    else text('Sem variações selecionadas entre os registros acessíveis.');
   }
   }
   heading('Qualidade dos dados');
   text(`Amostra: ${view.quality.recordCount} registros. Cobertura de dias completos: ${number(view.quality.coveragePercentage)}% (${view.quality.daysWithRecords} de ${view.quality.completeAccessibleDays}). Dias parciais/em andamento: ${view.quality.partialDays}.`);
   text(`Padrões: mínimo de ${view.quality.minimumRecords} registros em ${view.quality.minimumDays} dias completos; regra de produto, não validade clínica.`);
   if('insights' in view){
    heading('Observações descritivas auditáveis');
    if(!view.insights.length)text('Amostra insuficiente para destacar observações.');
    for(const insight of view.insights){text(insight.text);text(`Amostra ${insight.sampleSize}; dias ${insight.days}; regra ${insight.rule}.`,8);}
    if(view.contexts){
     heading('Contextos autorizados');
     text('Categorias escolhidas pelo paciente. Um registro pode ter várias categorias. Associações são exploratórias e não estabelecem causalidade.');
     const labels:Record<string,string>={WORK:'Trabalho',RELATIONSHIPS:'Relacionamentos',FAMILY:'Família',HEALTH:'Saúde',SLEEP:'Sono',STUDY:'Estudos',LEISURE:'Lazer',OTHER:'Outro'};
     if(view.contexts.length)table(['Categoria','Registros / dias','Intensidade','Amostra'],view.contexts.map(c=>[labels[c.tag]??c.tag,`${c.recordCount} / ${c.daysWithRecords}`,number(c.meanIntensity),c.status==='AVAILABLE'?'Disponível':'Insuficiente']),[0.28,0.24,0.2,0.28]);
     else text('Sem categorias autorizadas neste período.');
     for(const context of view.contexts.filter(c=>c.status==='AVAILABLE')){
      heading(`Emoções em ${labels[context.tag]??context.tag}`);
      table(['Emoção','Registros','Participação (%)','Média'],context.frequencies.map(f=>[label(f.name),number(f.count),number(f.percentage),number(f.meanIntensity)]),[0.4,0.15,0.25,0.2]);
     }
    }
    if(view.preparation){
     heading('Preparação da sessão');
     for(const question of view.preparation.questions)text(question);
     for(const activity of view.preparation.activities)text(`Atividades ${activity.status==='COMPLETED'?'concluídas':activity.status==='IN_PROGRESS'?'em andamento':'encerradas sem conclusão'}: ${activity.count}.`);
     for(const limit of view.preparation.limitations)text(limit,9);
     heading('Metas compartilhadas');
     text('Situação atual das metas, consultada na geração. Observações abaixo limitadas ao período selecionado; medidas autorrelatadas sem score global.');
     for(const goal of options.goals){
      heading(label(goal.title));text(label(goal.measurement));text(`Unidade: ${label(goal.unit)}; status: ${goal.status}; referência: ${number(goal.baseline)}; alvo combinado: ${number(goal.target)}.`);
      const values=goal.observations.filter(o=>o.createdAt>=view.window.from&&o.createdAt<view.window.to);
      if(values.length)table(['Data','Valor observado'],values.map(o=>[day(o.createdAt),number(o.value)]),[0.5,0.5]);else text('Sem valores compartilhados no período.');
     }
     if(!options.goals.length)text('Sem metas compartilhadas disponíveis.');
    }
   }
   if(options.mode==='FULL'){
   heading('Evolução diária');
   text('Dias sem registro não representam intensidade zero. Cobertura informa os limites do histórico compartilhado.');
   table(['Dia (UTC)','Registros','Intensidade média','Cobertura'],view.daily.map(d=>[day(d.date),number(d.recordCount),number(d.meanIntensity),coverage[d.coverage]]),[0.2,0.14,0.3,0.36]);
   }
   room('taxonomy' in view?240:160);heading('Como ler este relatório');
   text('Frequência = registros da emoção / total autorizado × 100. Intensidade média = soma das intensidades / número de registros. Médias e percentuais são arredondados em até quatro casas decimais.');
   if('taxonomy' in view)text('Variações: % total usa todos os registros; % na emoção usa todos os registros da emoção, inclusive sem variação. Variabilidade = raiz de [média dos quadrados - quadrado da média]. Mudanças de participação são diferenças em pontos percentuais, sem interpretação clínica. A comparação exige ao menos dois registros em cada período, histórico completo e período encerrado.');
   text('Somente registros acessíveis no momento da consulta entram nos cálculos. Não são incluídos textos, notas, áudios ou dados de outros pacientes. Novas consultas refletem alterações de vínculo e consentimento. Uma cópia já baixada permanece com quem a recebeu.');
   const pages=doc.bufferedPageRange();
   for(let i=0;i<pages.count;i++){
    doc.switchToPage(i);
    // The footer is intentionally outside the body margin. Prevent PDFKit from
    // adding a new page when laying it out below that margin.
    const margin=doc.page.margins.bottom;doc.page.margins.bottom=0;
    doc.font('Helvetica').fontSize(8).fillColor('#62776d').text(`Acolira | Uso restrito ao acompanhamento | ${i+1} / ${pages.count}`,48,doc.page.height-38,{width,align:'center',lineBreak:false});
    doc.page.margins.bottom=margin;
   }
   doc.end();
  } catch(error){doc.destroy();reject(error);}
 });
}
