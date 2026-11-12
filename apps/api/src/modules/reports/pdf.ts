import PDFDocument from 'pdfkit';
import type { z } from 'zod';
import type { goalObservation, goalInput } from '../goals/contracts.js';
import type { advancedView, basicView } from '../analytics/contracts.js';
import { AppError } from '../../shared/errors.js';
import { calendarDay } from '../care/home-focus-rules.js';

export type ReportView = z.infer<typeof basicView> | z.infer<typeof advancedView>;
type Goal = {
  title: string; measurement: string; unit: string; status: string;
  baseline: number | null; target: number | null;
  trackingType?: z.infer<typeof goalInput>['trackingType'];
  frequencyTarget?: number | null | undefined;
  observations: (z.infer<typeof goalObservation> & { createdAt: string })[];
};
type Options = {
  patientName?: string;
  professionalName?: string;
  mode: 'FULL' | 'SESSION';
  goals: Goal[];
  /** Fuso do paciente (R1) para datar observações; nunca impresso. */
  patientTimeZone?: string;
  /** Fuso da psicóloga (R2) para a data de emissão; nunca impresso. */
  emissionTimeZone?: string;
};

const BRAND = '#335E4E';
const INK = '#263C35';
const MUTED = '#64766D';
const HAIR = '#E1E9E4';
const LIGHT = '#F3F6F3';
const COLORS = ['#789A8D', '#8EAAC6', '#D69A95', '#E6BF7D', '#A8BEA2', '#AA9DBC'] as const;
const reportColor = (index: number): string => COLORS[index % COLORS.length] ?? COLORS[0];
const CONTEXT: Record<string,string> = {
  WORK: 'Trabalho', RELATIONSHIPS: 'Relacionamentos', FAMILY: 'Família',
  HEALTH: 'Saúde', SLEEP: 'Sono', STUDY: 'Estudos', LEISURE: 'Lazer', OTHER: 'Outro',
};
const WEEKDAYS = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
const COMPARISON: Record<string,string> = {
  COMPARABLE: 'Comparável', PARTIAL_HISTORY: 'Histórico parcialmente autorizado',
  INCOMPLETE_PERIOD: 'Período em andamento', INSUFFICIENT_DATA: 'Dados insuficientes',
};

const fmt = (value:number|null|undefined, digits=1) => value == null
  ? '—'
  : value.toLocaleString('pt-BR', { maximumFractionDigits: digits });
const date = (value:string) => value.slice(0,10).split('-').reverse().join('/');
const safe = (value:string|null|undefined, fallback='Não informado', maxLength=1000) => (value ?? fallback)
  .normalize('NFC')
  .replace(/\p{Cc}/gu, (character) => {
    const code = character.charCodeAt(0);
    return code <= 0x1f || code === 0x7f ? ' ' : character;
  })
  // PDFKit's built-in Helvetica is WinAnsi. Preserve Portuguese accents and
  // replace unsupported scripts/emoji without passing raw glyphs to the font.
  .replace(/[–—−]/g, '-')
  .replace(/[“”]/g, '"').replace(/[‘’]/g, "'")
  .replace(/[^\x20-\x7e\xa0-\xff]/g, '?')
  .slice(0, maxLength);
const emotionName = (item:{name:string|null}) => safe(item.name, 'Sem classificação', 100);

/**
 * One PDF source of truth for the same patient-scoped, authorized data shown in
 * Pacientes > [paciente] > Relatórios. No patient notes, raw context, audio,
 * clinical scores, cross-patient data or fabricated trends enter this renderer.
 */
export function renderReport(
  view:ReportView,
  generatedAt = new Date(),
  options:Options = { mode:'FULL', goals:[] },
):Promise<Buffer> {
  return new Promise((resolve,reject)=>{
    const doc = new PDFDocument({
      size:'A4', margin:44, bufferPages:true, compress:true,
      info:{
        Title:'Acolira - Relatório emocional por paciente',
        Author:'Acolira',
        Subject:'Síntese descritiva de registros emocionais autorizados',
        CreationDate:generatedAt,
      },
    });
    const parts:Buffer[]=[];
    let byteCount=0;
    let settled=false;
    const fail=(error:Error)=>{if(!settled){settled=true;reject(error);}};
    doc.on('data',(chunk:Buffer)=>{
      byteCount+=chunk.length;
      if(byteCount>2*1024*1024){const error=new AppError('REPORT_SIZE_EXCEEDED',503);doc.destroy(error);fail(error);return;}
      parts.push(chunk);
    });
    doc.on('error',fail);
    doc.on('end',()=>{if(!settled){settled=true;resolve(Buffer.concat(parts));}});

    const LEFT=44;
    const WIDTH=doc.page.width-88;
    const BOTTOM=doc.page.height-62;
    let y=42;
    const isAdvanced='comparison' in view;
    const sorted=[...view.summary.frequencies].sort((a,b)=>b.count-a.count || a.emotionId.localeCompare(b.emotionId));
    const palette=new Map(sorted.map((item,i)=>[item.emotionId,reportColor(i)]));

    function page(){
      doc.addPage();
      y=45;
      doc.rect(LEFT,y,4,16).fill(BRAND);
      doc.font('Helvetica-Bold').fontSize(9).fillColor(BRAND).text('ACOLIRA  /  RELATÓRIO EMOCIONAL',LEFT+13,y+2,{width:WIDTH-13});
      y+=35;
    }
    function room(height:number){if(y+height>BOTTOM)page();}
    function line(text:string, size=9.5, color=INK, opts:{bold?:boolean;indent?:number;spacing?:number}={}){
      const indent=opts.indent??0;
      doc.font(opts.bold?'Helvetica-Bold':'Helvetica').fontSize(size);
      const value=safe(text,'');
      const measured=doc.heightOfString(value,{width:WIDTH-indent,lineGap:2});
      room(measured+(opts.spacing??7));
      doc.font(opts.bold?'Helvetica-Bold':'Helvetica').fontSize(size).fillColor(color)
        .text(value,LEFT+indent,y,{width:WIDTH-indent,lineGap:2});
      y+=measured+(opts.spacing??7);
    }
    function section(title:string,description?:string,expected=54){
      room(expected+40);
      y+=11;
      doc.roundedRect(LEFT,y+2,4,16,2).fill(BRAND);
      doc.font('Helvetica-Bold').fontSize(13).fillColor(INK).text(title,LEFT+13,y,{width:WIDTH-13});
      y+=24;
      if(description)line(description,8.5,MUTED,{spacing:9});
    }
    function card(x:number, top:number, width:number, height:number){
      doc.roundedRect(x,top,width,height,10).fillAndStroke('#FFFFFF',HAIR);
    }
    function empty(message:string){
      room(39);
      doc.roundedRect(LEFT,y,WIDTH,32,6).fill(LIGHT);
      doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(message,LEFT+12,y+10,{width:WIDTH-24});
      y+=42;
    }
    function note(message:string){
      doc.font('Helvetica').fontSize(8);
      const height=doc.heightOfString(safe(message),{width:WIDTH-24,lineGap:2})+18;
      room(height+8);
      doc.roundedRect(LEFT,y,WIDTH,height,7).fill(LIGHT);
      doc.font('Helvetica').fontSize(8).fillColor(MUTED).text(safe(message),LEFT+12,y+9,{width:WIDTH-24,lineGap:2});
      y+=height+10;
    }
    function table(headers:string[], rows:string[][], fractions:number[]){
      const widths=fractions.map(f=>f*WIDTH);
      const renderRow=(cells:string[],isHeader:boolean)=>{
        doc.font(isHeader?'Helvetica-Bold':'Helvetica').fontSize(isHeader?8:8.6);
        const heights=cells.map((value,i)=>doc.heightOfString(safe(value),{width:Math.max(20,widths[i]!-14),lineGap:2}));
        const rowHeight=Math.max(28,Math.max(...heights)+13);
        if(y+rowHeight>BOTTOM){page();if(!isHeader)renderRow(headers,true);}
        if(isHeader)doc.roundedRect(LEFT,y,WIDTH,rowHeight,5).fill(LIGHT);
        else if(rows.indexOf(cells)%2===1)doc.rect(LEFT,y,WIDTH,rowHeight).fill('#FAFCFB');
        let x=LEFT;
        cells.forEach((value,i)=>{
          doc.font(isHeader?'Helvetica-Bold':'Helvetica').fontSize(isHeader?8:8.6).fillColor(isHeader?MUTED:INK)
            .text(safe(value),x+7,y+7,{width:widths[i]!-14,lineGap:2});
          x+=widths[i]!;
        });
        doc.moveTo(LEFT,y+rowHeight).lineTo(LEFT+WIDTH,y+rowHeight).lineWidth(.5).strokeColor(HAIR).stroke();
        y+=rowHeight;
      };
      renderRow(headers,true);
      rows.forEach(row=>renderRow(row,false));
      y+=12;
    }
    function bar(x:number,top:number,width:number,height:number,ratio:number,color:string){
      doc.roundedRect(x,top,width,height,height/2).fill('#EDF1EE');
      if(ratio>0)doc.roundedRect(x,top,Math.max(2,width*Math.min(1,ratio)),height,height/2).fill(color);
    }
    function donut(cx:number,cy:number,radius:number,parts:{share:number;color:string}[]){
      let angle=-Math.PI/2;
      for(const item of parts){
        if(item.share<=0)continue;
        const end=angle+item.share*2*Math.PI;
        doc.moveTo(cx,cy).lineTo(cx+radius*Math.cos(angle),cy+radius*Math.sin(angle));
        // Cubic Bézier approximation of each arc, avoiding PDFKit arc units
        // (and keeping tiny and full-circle segments geometrically correct).
        while(angle<end-1e-9){
          const next=Math.min(end,angle+Math.PI/3);
          const k=4/3*Math.tan((next-angle)/4);
          const x0=cx+radius*Math.cos(angle),y0=cy+radius*Math.sin(angle);
          const x3=cx+radius*Math.cos(next),y3=cy+radius*Math.sin(next);
          doc.bezierCurveTo(
            x0-radius*Math.sin(angle)*k,y0+radius*Math.cos(angle)*k,
            x3+radius*Math.sin(next)*k,y3-radius*Math.cos(next)*k,
            x3,y3,
          );
          angle=next;
        }
        doc.closePath().fill(item.color);
      }
      doc.circle(cx,cy,radius*.61).fill('#FFFFFF');
      doc.font('Helvetica-Bold').fontSize(18).fillColor(INK).text(fmt(view.summary.recordCount,0),cx-42,cy-14,{width:84,align:'center'});
      doc.font('Helvetica').fontSize(8).fillColor(MUTED).text('registros',cx-42,cy+9,{width:84,align:'center'});
    }

    try {
      // IDENTIFICATION / report overview
      doc.rect(LEFT,43,4,29).fill(BRAND);
      doc.font('Helvetica-Bold').fontSize(11).fillColor(BRAND).text('acolira',LEFT+14,42);
      doc.font('Helvetica').fontSize(7.6).fillColor(MUTED).text('ACOMPANHAMENTO EMOCIONAL',LEFT+14,59);
      y=92;
      doc.font('Helvetica-Bold').fontSize(22).fillColor(INK).text(options.mode==='SESSION'?'Preparação da sessão':'Relatório emocional',LEFT,y,{width:WIDTH});
      y+=34;
      line(`Paciente: ${safe(options.patientName??'Identificação não disponível')}`,10,INK,{bold:true,spacing:5});
      if(options.professionalName)line(`Psicóloga: ${safe(options.professionalName)}`,9,MUTED,{spacing:5});
      line(`Período: ${date(view.window.from)} a ${date(view.window.to)} (data final exclusiva) | datas no calendário local do paciente`,9,MUTED,{spacing:4});
      line(`Emitido em: ${generatedAt.toLocaleDateString('pt-BR',{timeZone:options.emissionTimeZone??'UTC'})} | Plano de análises: ${isAdvanced?'Avançado':'Profissional'}`,8.5,MUTED,{spacing:14});
      if(!view.window.historyComplete)note('Histórico parcialmente autorizado. Os indicadores incluem apenas registros acessíveis neste vínculo.');
      if(!view.window.periodComplete)note('O período selecionado está em andamento. Os valores podem ser atualizados por registros posteriores.');
      if(view.summary.recordCount===0)note('Não há registros autorizados no período. Valores ausentes não devem ser interpretados como intensidade zero.');

      // Four cards equivalent to web's summary cards; intentionally no general intensity score.
      room(86);
      const stats=[
        {label:'REGISTROS',value:fmt(view.summary.recordCount,0)},
        {label:'DIAS COM REGISTROS',value:fmt(view.summary.daysWithRecords,0)},
        {label:'EMOÇÃO MAIS REGISTRADA',value:sorted[0]?emotionName(sorted[0]):'—'},
        {label:'EMOÇÕES DISTINTAS',value:fmt(sorted.length,0)},
      ];
      const gap=8,statWidth=(WIDTH-gap*3)/4;
      stats.forEach((item,i)=>{
        const x=LEFT+i*(statWidth+gap);
        card(x,y,statWidth,72);
        doc.font('Helvetica-Bold').fontSize(7.1).fillColor(MUTED).text(item.label,x+10,y+11,{width:statWidth-20});
        doc.font('Helvetica-Bold').fontSize(item.value.length>17?10.5:item.value.length>11?12.5:18).fillColor(INK)
          .text(item.value,x+10,y+32,{width:statWidth-20,height:31,ellipsis:true});
      });
      y+=83;

      section('Distribuição das emoções','Participação de cada emoção nos registros do período.',170);
      if(view.summary.recordCount){
        const top=sorted.slice(0,5);
        const other=sorted.slice(5).reduce((sum,f)=>sum+f.count,0);
        const grouped=[...top.map((f,i)=>({name:emotionName(f),count:f.count,color:reportColor(i)})),...(other?[{name:'Outras emoções',count:other,color:reportColor(5)}]:[])];
        room(179);
        card(LEFT,y,WIDTH,166);
        donut(LEFT+92,y+83,59,grouped.map(g=>({share:g.count/view.summary.recordCount,color:g.color})));
        const rowX=LEFT+181, rowWidth=WIDTH-193;
        grouped.forEach((entry,i)=>{
          const py=y+15+i*24;
          doc.circle(rowX+4,py+6,4).fill(entry.color);
          doc.font('Helvetica').fontSize(9).fillColor(INK).text(safe(entry.name),rowX+15,py,{width:rowWidth-92,ellipsis:true,height:14});
          bar(rowX+15,py+14,rowWidth-88,5,entry.count/view.summary.recordCount,entry.color);
          doc.font('Helvetica-Bold').fontSize(8.5).fillColor(INK).text(`${entry.count}  (${fmt(entry.count/view.summary.recordCount*100)}%)`,rowX+rowWidth-80,py+2,{width:78,align:'right'});
        });
        y+=176;
      }else empty('Distribuição indisponível: nenhum registro autorizado.');
      note('Os percentuais descrevem a proporção de REGISTROS, não a proporção do tempo em que a pessoa sentiu determinada emoção.');

      section('Intensidade por emoção','Mediana, faixa observada e número de registros para cada emoção.',110);
      if(sorted.length){
        table(['Emoção','Registros','Participação','Mediana','Faixa (1–5)'],sorted.map(f=>[
          emotionName(f),fmt(f.count,0),`${fmt(f.count/view.summary.recordCount*100)}%`,
          f.medianIntensity==null?'—':`${fmt(f.medianIntensity)}/5`,
          f.minIntensity==null||f.maxIntensity==null?'—':`${f.minIntensity}–${f.maxIntensity}`,
        ]),[.33,.13,.19,.16,.19]);
      }else empty('Nenhuma intensidade informada para o período.');
      note('As intensidades são calculadas separadamente por emoção. O Acolira não utiliza uma pontuação emocional geral ou um índice automático de melhora/piora.');

      section('Linha do tempo dos registros','Um ponto representa a intensidade mediana de uma emoção registrada em determinado dia.',226);
      const points=view.emotionDays.filter(p=>p.medianIntensity!=null);
      if(points.length){
        room(218);
        const chartY=y,plotX=LEFT+34,plotW=WIDTH-53,plotTop=y+20,plotH=154;
        card(LEFT,y,WIDTH,207);
        const at=(dateString:string)=>Date.parse(`${dateString}T00:00:00.000Z`);
        const start=at(view.window.from.slice(0,10));
        const span=Math.max(1,view.window.days-1);
        for(let intensity=1;intensity<=5;intensity++){
          const yy=plotTop+plotH-(intensity-1)*plotH/4;
          doc.moveTo(plotX,yy).lineTo(plotX+plotW,yy).lineWidth(.5).strokeColor(HAIR).stroke();
          doc.font('Helvetica').fontSize(7.7).fillColor(MUTED).text(String(intensity),LEFT+9,yy-4,{width:17,align:'right'});
        }
        const step=Math.max(1,Math.ceil(view.window.days/6));
        for(let i=0;i<view.window.days;i+=step){
          const d=new Date(start+i*86400000).toISOString().slice(0,10);
          const xx=plotX+(i/span)*plotW;
          doc.font('Helvetica').fontSize(7).fillColor(MUTED).text(d.slice(5).split('-').reverse().join('/'),xx-14,plotTop+plotH+9,{width:30,align:'center'});
        }
        points.forEach((p)=>{
          const i=Math.max(0,Math.min(span,Math.round((at(p.date)-start)/86400000)));
          const xx=plotX+i/span*plotW;
          const yy=plotTop+plotH-((p.medianIntensity??1)-1)*plotH/4;
          const color=palette.get(p.emotionId)??COLORS[0];
          doc.circle(xx,yy,3.9).fillAndStroke(color,'#FFFFFF');
        });
        y=chartY+218;
        line('Cores correspondem às emoções da tabela. Dias sem registro não são preenchidos nem conectados por linhas.',8,MUTED,{spacing:4});
        line('Data do acontecimento informada no registro. Horários e agrupamentos no calendário local do paciente.',8,MUTED,{spacing:9});
      }else empty('Não há pontos de intensidade para mostrar na linha do tempo.');

      section('Contextos compartilhados','Categorias que o paciente autorizou utilizar nas análises.',145);
      if(view.contextCounts.length){
        const count=view.summary.recordCount;
        const ranked=[...view.contextCounts].sort((a,b)=>b.recordCount-a.recordCount);
        room(Math.min(6,ranked.length)*24+16);
        for(const [i,item] of ranked.slice(0,6).entries()){
          const cy=y+4+i*24;
          const title=CONTEXT[item.tag]??safe(item.tag);
          doc.font('Helvetica').fontSize(9).fillColor(INK).text(title,LEFT+5,cy,{width:125,ellipsis:true});
          bar(LEFT+145,cy+4,WIDTH-230,8,count?item.recordCount/count:0,reportColor(i));
          doc.font('Helvetica-Bold').fontSize(9).fillColor(INK).text(`${item.recordCount}  (${fmt(count?item.recordCount/count*100:0)}%)`,LEFT+WIDTH-81,cy,{width:79,align:'right'});
        }
        y+=Math.min(6,ranked.length)*24+10;
        if(ranked.length>6)line(`Outras categorias: ${ranked.length-6}.`,8,MUTED);
      }else empty('Nenhum contexto autorizado para análise no período.');
      note('Uma ocorrência pode ter mais de um contexto. Por isso, os percentuais das categorias podem somar mais de 100%. Ausência de categoria não significa ausência de contexto.');

      section('Pontos para revisar na sessão','Sugestões de leitura dos dados, sem diagnóstico ou conclusões clínicas.',120);
      const main=sorted[0];
      const commonContext=view.contextCounts[0];
      const pointsForReview=[
        main?`${emotionName(main)} aparece em ${main.count} dos ${view.summary.recordCount} registros do período.`:null,
        main?.medianIntensity!=null?`Intensidade mediana informada para ${emotionName(main!)}: ${fmt(main.medianIntensity)}/5.`:null,
        commonContext?`${CONTEXT[commonContext.tag]??safe(commonContext.tag)} aparece em ${commonContext.recordCount} registros com contexto compartilhado.`:null,
      ].filter((entry):entry is string=>entry!==null);
      if(pointsForReview.length){
        pointsForReview.forEach((item,i)=>{
          room(38);
          doc.circle(LEFT+13,y+11,11).fill(LIGHT);
          doc.font('Helvetica-Bold').fontSize(9).fillColor(BRAND).text(String(i+1),LEFT+7,y+6,{width:12,align:'center'});
          line(item,9,INK,{indent:33,spacing:11});
        });
      }else empty('Sem dados suficientes para reunir observações neste período.');

      // Exclusive to the Advanced plan. Basic PDF cannot disclose expanded
      // analytical data by virtue of PDF_REPORTS alone.
      if(isAdvanced){
        section('Análises avançadas','Explorações descritivas adicionais do plano Avançado.',83);
        section('Comparação entre períodos',undefined,85);
        line(`Período anterior: ${date(view.previous.window.from)} a ${date(view.previous.window.to)} (fim exclusivo).`,9,MUTED);
        line(`Comparabilidade: ${COMPARISON[view.comparison.status]??safe(view.comparison.status)}.`,9,MUTED);
        if(view.comparison.status==='COMPARABLE'){
          const previous=new Map(view.previous.summary.frequencies.map(f=>[f.emotionId,f]));
          const current=new Map(view.summary.frequencies.map(f=>[f.emotionId,f]));
          const differences=view.comparison.emotionShareChanges.map(item=>{
            const before=previous.get(item.emotionId),after=current.get(item.emotionId);
            return [emotionName(after??before??{name:null}),
              fmt(before?.count??0,0),fmt(after?.count??0,0),
              `${item.percentagePointDelta>0?'+':''}${fmt(item.percentagePointDelta)} p.p.`,
              `${fmt(before?.medianIntensity)} / ${fmt(after?.medianIntensity)}`];
          });
          table(['Emoção','Antes (n)','Agora (n)','Participação','Mediana antes/agora'],differences,[.26,.13,.13,.2,.28]);
          note(`Amostras: ${view.previous.summary.recordCount} registros anteriores e ${view.summary.recordCount} atuais. Diferenças descrevem registros, não evolução ou deterioração clínica.`);
        }else note('Não há dois períodos completos, comparáveis e autorizados com amostra suficiente para calcular a diferença.');

        section('Emoção por contexto',undefined,85);
        if(view.contexts?.length){
          const grouped=view.contexts.filter(c=>c.status==='AVAILABLE');
          if(grouped.length){
            for(const context of grouped){
              line(`${CONTEXT[context.tag]??safe(context.tag)} - ${context.recordCount} registros em ${context.daysWithRecords} dias`,9,INK,{bold:true});
              table(['Emoção','Registros no contexto','Mediana'],context.frequencies.map(f=>[emotionName(f),fmt(f.count,0),fmt(f.medianIntensity)]),[.45,.32,.23]);
            }
          }else empty('Há contextos registrados, mas nenhum possui amostra suficiente para detalhamento.');
        }else empty('Sem dados de contexto autorizados.');
        line('Associação observada entre emoções e contextos não confirma causa ou gatilho.',8,MUTED);

        section('Distribuição por dia e horário',undefined,105);
        const slots=[...view.patterns.heatmap].filter(slot=>slot.recordCount>0)
          .sort((a,b)=>b.recordCount-a.recordCount||a.weekday-b.weekday||a.hour-b.hour).slice(0,8);
        if(slots.length){
          table(['Dia','Horário (local)','Registros'],slots.map(slot=>[WEEKDAYS[slot.weekday]??'—',`${slot.hour}h a ${slot.hour+1}h`,fmt(slot.recordCount,0)]),[.46,.3,.24]);
        }else empty('Não há registros para a distribuição por horários.');
        line('Faixas calculadas com a data/hora de ocorrência informada, não com o horário em que o paciente esteve em determinado estado emocional.',8,MUTED);

        if(view.preparation?.activities.length){
          section('Atividades compartilhadas',undefined,66);
          const activities=view.preparation.activities;
          const activityLabel:Record<string,string>={COMPLETED:'Concluída',IN_PROGRESS:'Em andamento',CANCELED:'Encerrada',ABANDONED:'Encerrada sem conclusão'};
          table(['Situação informada','Quantidade'],activities.map(item=>[activityLabel[item.status]??safe(item.status),fmt(item.count,0)]),[.7,.3]);
          line('As quantidades descrevem registros de atividade e não medem adesão ao tratamento.',8,MUTED);
        }

        section('Metas estruturadas compartilhadas',undefined,95);
        if(options.goals.length){
          for(const goal of options.goals){
            line(safe(goal.title),10,INK,{bold:true});
            const qualitative=goal.trackingType==='QUALITATIVE';
            const checkin=['FREQUENCY','ACTION','BEHAVIORAL'].includes(goal.trackingType??'');
            line(checkin
              ? `Acompanhamento por check-ins: ${safe(goal.measurement)}${goal.trackingType==='FREQUENCY' ? ` | Frequência: ${fmt(goal.frequencyTarget,0)} dias por semana` : ''} | Situação: ${safe(goal.status)}`
              : qualitative
              ? `Acompanhamento qualitativo: ${safe(goal.measurement)} | Situação: ${safe(goal.status)}`
              : `Medida: ${safe(goal.measurement)} | Unidade: ${safe(goal.unit)} | Situação: ${safe(goal.status)}`,8.5,MUTED);
            if(!qualitative&&!checkin)line(`Referência inicial: ${fmt(goal.baseline)} | Alvo combinado: ${fmt(goal.target)}`,8.5,MUTED);
            const localDay=(iso:string)=>calendarDay(iso,options.patientTimeZone??'UTC');
            const observations=goal.observations.filter(obs=>localDay(obs.createdAt)>=view.window.from.slice(0,10)&&localDay(obs.createdAt)<view.window.to.slice(0,10));
            if(observations.length)table(['Data',checkin?'Check-in compartilhado':qualitative?'Experiência compartilhada':'Valor compartilhado'],observations.map(obs=>[
              date('kind' in obs && obs.kind==='CHECKIN' ? obs.date : localDay(obs.createdAt)), 'kind' in obs
                ? obs.kind==='CHECKIN'
                  ? {DONE:'Consegui hoje',PARTIAL:'Parcialmente',NOT_DONE:'Não consegui',NO_OPPORTUNITY:'Não tive oportunidade'}[obs.outcome]
                  : {PRACTICED:'Consegui praticar',DIFFICULT:'Tive dificuldade',NOT_TODAY:'Hoje não'}[obs.outcome]
                : fmt(obs.value),
            ]),[.5,.5]);
            else line('Sem registros compartilhados no período.',8,MUTED);
          }
        }else empty('Não há metas estruturadas compartilhadas no período.');
      }

      section('Como interpretar este relatório',undefined,90);
      line(`Base observada: ${view.summary.recordCount} registros, distribuídos em ${view.summary.daysWithRecords} dias.`,9,INK);
      line('Cada registro informa uma emoção predominante e sua intensidade. A frequência de uma emoção não representa o tempo vivido com ela.',9,MUTED);
      line('Dias sem registro são ausência de informação. Quando houver histórico parcial, somente o período autorizado entra nos cálculos.',9,MUTED);
      line('Este documento apresenta dados descritivos para apoiar o acompanhamento profissional. Não constitui diagnóstico, laudo, classificação de risco ou aferição de resultado terapêutico.',9,MUTED);
      line('Conteúdos privados do paciente, notas, áudios e comentários livres não são incluídos na emissão.',9,MUTED);

      const pages=doc.bufferedPageRange();
      for(let i=0;i<pages.count;i++){
        doc.switchToPage(i);
        const bottomMargin=doc.page.margins.bottom;
        doc.page.margins.bottom=0;
        const footerY=doc.page.height-37;
        doc.moveTo(LEFT,footerY-8).lineTo(LEFT+WIDTH,footerY-8).lineWidth(.6).strokeColor(HAIR).stroke();
        doc.font('Helvetica').fontSize(7.8).fillColor(MUTED)
          .text(`Acolira  |  Documento reservado ao acompanhamento profissional  |  ${i+1} / ${pages.count}`,LEFT,footerY,{width:WIDTH,align:'center',lineBreak:false});
        doc.page.margins.bottom=bottomMargin;
      }
      doc.end();
    }catch(error){doc.destroy();fail(error instanceof Error?error:new Error('Falha ao renderizar relatório'));}
  });
}
