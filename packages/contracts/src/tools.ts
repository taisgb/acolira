/** Pure, platform-independent activity rules. No patient content is stored here. */
export type Values = Record<string, unknown>;
export type ToolField =
 | {kind:'text';min:number;max:number}|{kind:'number';min:number;max:number;integer:boolean}
 | {kind:'boolean'}|{kind:'choice';options:{id:string;label:string}[]}|{kind:'emotion'}|{kind:'date_time'}
 | {kind:'reference';source:'answer'|'config'|'artifact';key:string}
 | {kind:'list';min:number;max:number;item:ToolField;unique:boolean;exclusive?:string[]}
 | {kind:'object';fields:{key:string;required:boolean;field:ToolField}[];minFilled:number};
export type ToolStep = {id:string;key:string;type:string;title:string;description:string;required:boolean;order:number;
 condition:{all:{source:'answer'|'config'|'session';key:string;op:'eq'|'in'|'exists'|'missing';value?:string|boolean|string[]}[]} | null;
 config:{answer:ToolField|null;phase?:'MAIN'|'PLAN'|'REVIEW'|'CREATE'|'USE';timerSeconds?:number[];repeatBy?:string;sourceKeys?:string[];[key:string]:unknown}};
export type ToolDefinition = {code:string;version:string;steps:ToolStep[];defaults:Values;rules:{phases:string[];artifact:boolean;firstAssignmentInstruction:boolean;requiresGuidance:boolean;requiresContentReview?:boolean};assignmentFields:{key:string;required:boolean;field:ToolField}[]};
export const labels:Record<string,string> = {
 focus:'Foco da atividade',allowScheduling:'Permitir data no planejamento',reviewBy:'Data sugerida para revisão',showMatrix:'Comparar alternativas',timerSeconds:'Tempo sugerido',domains:'Áreas da vida',priorGuidanceConfirmed:'Confirme que a orientação prévia foi realizada',contentReviewConfirmed:'Revisei esta adaptação e combinei seu uso com o paciente',reviewEnabled:'Permitir revisão da tentativa',title:'Título',negotiationEnabled:'Incluir negociação',views:'Vistas do corpo',rounds:'Rodadas',partA:'Primeira parte',partB:'Segunda parte',modes:'Partes, modos ou estados definidos no acompanhamento',modeTerm:'Termo utilizado',needs:'Necessidades disponíveis',creationMode:'Forma de criação',initialTexts:'Rascunho inicial do cartão',label:'Nome',text:'Texto',primary:'Emoção principal',secondary:'Outras emoções',shortTerm:'No curto prazo',after:'Depois',pleasure:'Prazer ou interesse',accomplishment:'Sensação de realização',advantages:'Vantagens',costs:'Custos',away:'Ações que me afastam do que importa neste contexto',toward:'Ações que me aproximam do que importa',bodyRegionId:'Região do corpo',view:'Vista',actionId:'Ação do lembrete',other:'Outra ação',keepReminder:'Apenas guardar o lembrete',front:'Frente',back:'Costas',livre:'Sem cronômetro',
 'relacoes-intimas':'Relações íntimas',familia:'Família',amizades:'Amizades','trabalho-estudo':'Trabalho ou estudo','saude-e-cuidado':'Saúde e cuidado','lazer-criatividade':'Lazer e criatividade','comunidade-contribuicao':'Comunidade e contribuição','espiritualidade-sentido':'Espiritualidade e sentido',outro:'Outro',
 'vinculo-seguranca':'Vínculo e segurança','autonomia-competencia':'Autonomia e competência','poder-expressar-sentimentos-e-necessidades':'Expressar sentimentos e necessidades','espontaneidade-prazer':'Espontaneidade e prazer','limites-realistas-autocontrole':'Limites realistas e autocontrole','outra-necessidade':'Outra necessidade','ainda-nao-sei':'Ainda não sei',
 cabeca:'Cabeça',pescoco:'Pescoço','ombro-esquerdo':'Ombro esquerdo','ombro-direito':'Ombro direito','braco-esquerdo':'Braço esquerdo','braco-direito':'Braço direito','mao-esquerda':'Mão esquerda','mao-direita':'Mão direita',torax:'Tórax',abdomen:'Abdômen',costas:'Costas',pelve:'Pelve','perna-esquerda':'Perna esquerda','perna-direita':'Perna direita','pe-esquerdo':'Pé esquerdo','pe-direito':'Pé direito',
 C01:'Quando usar',C02:'Mensagem que costuma aparecer',C03:'Necessidade percebida',C04:'Meu lembrete cuidadoso',C05:'Ações possíveis',C06:'Lembrete confirmado',
};
export const fieldLabel=(key:string)=>labels[key]??key.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/^./,c=>c.toUpperCase());
export const record=(v:unknown):v is Values=>v!==null&&typeof v==='object'&&!Array.isArray(v);
export function referenceOptions(source:unknown):{id:string;label:string}[]{
 if(!Array.isArray(source))return [];
 return source.flatMap(v=>typeof v==='string'?[{id:v,label:fieldLabel(v)}]:record(v)&&typeof v.id==='string'?[{id:v.id,label:String(v.label??v.text??v.title??v.name??v.id)}]:[]);
}
export function toggleSelection(current:string[],id:string,field:Extract<ToolField,{kind:'list'}>):string[]{
 if(current.includes(id))return current.filter(v=>v!==id);
 if(field.exclusive?.includes(id))return [id];
 const next=current.filter(v=>!field.exclusive?.includes(v));
 return next.length<field.max?[...next,id]:next;
}
export function applicable(step:ToolStep,answers:Values,config:Values,session:Values):boolean{
 return (step.condition?.all??[]).every(p=>{const source=p.source==='answer'?answers:p.source==='config'?config:session;const v=Object.hasOwn(source,p.key)?source[p.key]:undefined;
 if(p.op==='exists')return v!==undefined&&v!==null;if(p.op==='missing')return v===undefined||v===null;if(p.op==='eq')return v===p.value;return Array.isArray(p.value)&&typeof v==='string'&&p.value.includes(v);});
}
export function visibleSteps(def:ToolDefinition,answers:Values,config:Values,phase:string,sourceId:string|null,sourceAvailable=true):ToolStep[]{
 return def.steps.filter(s=>{
  const uiPhase=s.config.phase??(def.version==='1.0'&&def.code==='TCC-002'?(/^(10|11A|11B|12|13|14)$/.test(s.key)?'REVIEW':'PLAN'):def.version==='1.0'&&def.code==='DBT-002'?(/^1[1-3]$/.test(s.key)?'REVIEW':'PLAN'):undefined);
  return applicable(s,answers,config,{phase,sourceEmotionalRecordId:sourceId,sourceAvailable:Boolean(sourceId&&sourceAvailable)})&&(!uiPhase||uiPhase===phase);
 }).sort((a,b)=>a.order-b.order);
}
export function validValue(field:ToolField,v:unknown,context:Values,emotionIds?:Set<string>):boolean{
 if(field.kind==='text')return typeof v==='string'&&v.length>=field.min&&v.length<=field.max&&(field.min===0||Boolean(v.trim()));
 if(field.kind==='number')return typeof v==='number'&&Number.isFinite(v)&&v>=field.min&&v<=field.max&&(!field.integer||Number.isInteger(v));
 if(field.kind==='boolean')return typeof v==='boolean';if(field.kind==='choice')return typeof v==='string'&&field.options.some(o=>o.id===v);
 if(field.kind==='emotion')return typeof v==='string'&&Boolean(v)&&(!emotionIds||emotionIds.has(v));
 if(field.kind==='reference')return typeof v==='string'&&referenceOptions(context[field.key]).some(o=>o.id===v);
 if(field.kind==='date_time')return typeof v==='string'&&/^\d{4}-\d\d-\d\dT/.test(v)&&!Number.isNaN(Date.parse(v));
 if(field.kind==='list'){if(!Array.isArray(v)||v.length<field.min||v.length>field.max||!v.every(x=>validValue(field.item,x,context,emotionIds)))return false;
 if(field.unique&&new Set(v.map(x=>JSON.stringify(x))).size!==v.length)return false;if(v.length>1&&field.exclusive?.some(x=>v.includes(x)))return false;
 const ids=v.filter(record).map(x=>x.id).filter(x=>typeof x==='string');return new Set(ids).size===ids.length;}
 if(!record(v)||Object.keys(v).some(k=>!field.fields.some(f=>f.key===k)))return false;
 let filled=0;for(const f of field.fields){const next=v[f.key];if(next===undefined){if(f.required)return false;continue;}if(!validValue(f.field,next,context,emotionIds))return false;if(next!==''&&(!Array.isArray(next)||next.length))filled++;}return filled>=field.minFilled;
}
export function stepValid(step:ToolStep,value:unknown,values:Values,config:Values,artifact:Values={},emotions?:Set<string>):boolean{
 const f=step.config.answer;if(!f)return true;
 if(step.type==='preview_confirm'&&f.kind==='boolean'&&value!==true)return false;
 const context={...config,...artifact,...values};
 if(step.config.repeatBy){const ids=Array.isArray(values[step.config.repeatBy])?(values[step.config.repeatBy] as unknown[]).flatMap(v=>record(v)&&typeof v.id==='string'?[v.id]:[]):[];
 return record(value)&&Object.keys(value).every(id=>ids.includes(id))&&(!step.required||ids.every(id=>Object.hasOwn(value,id)))&&Object.values(value).every(v=>validValue(f,v,context,emotions));}
 if(!validValue(f,value,context,emotions))return false;
 return !step.config.minCombinedItems||record(value)&&Object.values(value).reduce<number>((n,v)=>n+(Array.isArray(v)?v.length:0),0)>=Number(step.config.minCombinedItems);
}
/** Clears dependent values after a branch/marker edit, leaving all other draft text intact. */
export function reconcile(def:ToolDefinition,values:Values,config:Values,phase:string,sourceId:string|null,sourceAvailable=true):Values{
 const next={...values};const ctx={...config,...next};
 for(const s of def.steps){if(!s.config.answer)continue;
 if(!applicable(s,next,config,{phase,sourceEmotionalRecordId:sourceId,sourceAvailable:Boolean(sourceId&&sourceAvailable)})){delete next[s.key];continue;}
 if(s.config.repeatBy&&record(next[s.key])){const ids=Array.isArray(next[s.config.repeatBy])?(next[s.config.repeatBy] as unknown[]).flatMap(v=>record(v)?[String(v.id)]:[]):[];next[s.key]=Object.fromEntries(Object.entries(next[s.key] as Values).filter(([k])=>ids.includes(k)));}
 const f=s.config.answer;if(f.kind==='reference'&&next[s.key]!==undefined&&!referenceOptions(ctx[f.key]).some(o=>o.id===next[s.key]))delete next[s.key];
 if(def.code==='TE-001'&&s.key==='02'&&record(next[s.key])){const v=next[s.key] as Values;if(Array.isArray(v.secondary))next[s.key]={...v,secondary:v.secondary.filter(x=>x!==v.primary)};}
 }return next;
}
export function mutation(def:ToolDefinition,values:Values,config:Values,phase:string,stored:{stepId:string;key:string;value:unknown}[],sourceId:string|null,sourceAvailable=true,artifact:Values={}){
 const clean=reconcile(def,values,config,phase,sourceId,sourceAvailable);const drafts:Values={};const accepted:Values={};
 for(const s of def.steps)if(s.config.answer&&clean[s.key]!==undefined&&stepValid(s,clean[s.key],clean,config,artifact))accepted[s.key]=clean[s.key];
 // Dependents of an incomplete marker/alternative are drafts too.
 for(const s of def.steps)if(accepted[s.key]!==undefined&&!stepValid(s,accepted[s.key],accepted,config,artifact))delete accepted[s.key];
 const answers=def.steps.flatMap(s=>{if(!s.config.answer)return [];const v=clean[s.key];
 if(accepted[s.key]!==undefined)return [{stepId:s.id,value:accepted[s.key]}];
 if(v!==undefined)drafts[s.key]=v;
 return stored.some(a=>a.key===s.key)?[{stepId:s.id,value:null}]:[];});
 return {answers,draftAnswers:drafts};
}
export function initialValues(session:{answers:{key:string;value:unknown}[];draftAnswers?:Values;configuration:Values;phase:string}):Values{
 const prefills=session.phase==='CREATE'&&record(session.configuration.initialTexts)?session.configuration.initialTexts:{};
 return {...prefills,...Object.fromEntries(session.answers.map(a=>[a.key,a.value])),...(session.draftAnswers??{})};
}
export function timerSettings(step:ToolStep,values:Values,config:Values){
 let seconds=step.config.timerSeconds??[];const from=step.config.durationFrom;
 if(typeof from==='string'){const [source,key]=from.split(':');const v=(source==='answer'?values:config)[key??''];const num=typeof v==='string'?({'30-segundos':30,'1-minuto':60,'2-minutos':120,'3-minutos':180,'5-minutos':300,livre:0}[v]??Number(v)):v;
 if(typeof num==='number'&&Number.isFinite(num)&&num>=0)seconds=[Math.ceil(num/Number(step.config.durationDivisor??1))];}
 return {seconds,breathing:step.type==='breathing_pacer',inhale:4000,exhale:4000};
}
export function previewRows(step:ToolStep,def:ToolDefinition,values:Values,artifact:Values|null){
 const source=step.type==='versioned_card'?(artifact??{}):values;
 const keys=step.config.sourceKeys??(step.type==='preview_confirm'||step.type==='versioned_card'?['C01','C02','C03','C04','C05']:[]);
 return keys.filter(k=>source[k]!==undefined).map(k=>({key:k,label:k.startsWith('C')?fieldLabel(k):def.steps.find(s=>s.key===k)?.title??fieldLabel(k),value:source[k]}));
}
export function displayValue(v:unknown):string{
 if(v===undefined||v===null||v==='')return '—';if(typeof v==='boolean')return v?'Sim':'Não';if(typeof v==='string')return labels[v]??v;if(typeof v==='number')return String(v);
 if(Array.isArray(v))return v.map(displayValue).join(' · ');if(record(v))return Object.entries(v).filter(([k])=>k!=='id').map(([k,x])=>`${fieldLabel(k)}: ${displayValue(x)}`).join('\n');return '';
}
export function markerLabel(marker:unknown,index:number):string{
 if(typeof marker==='string')return fieldLabel(marker);
 if(!record(marker))return `Item ${index+1}`;
 if(marker.bodyRegionId)return `${fieldLabel(String(marker.bodyRegionId))} · ${fieldLabel(String(marker.view))}`;
 return String(marker.label??marker.text??marker.title??`Item ${index+1}`);
}
export function configuredTitle(def:ToolDefinition,step:ToolStep,config:Values):string{
 if(def.code==='GES-003'){
  const a=String(config.partA??'a primeira parte'),b=String(config.partB??'a segunda parte');
  const titles:Record<string,string>={'02':`${a} quer…`,'03':`${b} quer…`,'04':`O que ${a} diria?`,'05':`Como ${b} responderia?`,'06':`O que ${a} gostaria que ${b} entendesse?`,'07':`O que ${b} gostaria que ${a} entendesse?`};return titles[step.key]??step.title;
 }
 if(def.code==='TE-001'&&step.key==='04')return `Qual ${String(config.modeTerm??'modo')} parece ter aparecido?`;
 if(def.code==='TE-001'&&step.key==='05')return `O que esse ${String(config.modeTerm??'modo')} dizia ou fazia você acreditar?`;
 return step.title;
}
export function formatAnswer(field:ToolField|null,value:unknown,context:Values,emotions:{id:string;name:string}[]=[]):string{
 if(value===undefined||value===null||value==='')return '—';
 if(field?.kind==='text'&&typeof value==='string')return value;
 if(field?.kind==='choice')return field.options.find(o=>o.id===value)?.label??displayValue(value);
 if(field?.kind==='reference')return referenceOptions(context[field.key]).find(o=>o.id===value)?.label??'Item indisponível';
 if(field?.kind==='emotion')return emotions.find(o=>o.id===value)?.name??'Emoção registrada';
 if(field?.kind==='list'&&Array.isArray(value))return value.map(v=>formatAnswer(field.item,v,context,emotions)).join(' · ');
 if(field?.kind==='object'&&record(value))return field.fields.filter(f=>f.key!=='id'&&value[f.key]!==undefined).map(f=>`${f.key==='partA'||f.key==='partB'?String(context[f.key]??fieldLabel(f.key)):fieldLabel(f.key)}: ${formatAnswer(f.field,value[f.key],context,emotions)}`).join('\n');
 return displayValue(value);
}
/** Legacy versions retain their answer contracts; internal specifications are not patient copy. */
export function patientDescription(step:ToolStep):string{
 if(step.config.technicalDescription!==undefined)return step.description;
 return /source_|assignment_config|\[texto\]|O app|componente|Somente quando|Repete para|Botão|configurável|Silhueta corporal acessível|campos obrigatórios/i.test(step.description)?'':step.description;
}
/** Coordinates are percentages within the same upright silhouette in both clients. */
export const bodyRegions = [
 {id:'cabeca',x:50,y:7},{id:'pescoco',x:50,y:17},
 {id:'ombro-direito',x:35,y:22},{id:'ombro-esquerdo',x:65,y:22},
 {id:'braco-direito',x:26,y:35},{id:'braco-esquerdo',x:74,y:35},
 {id:'mao-direita',x:20,y:49},{id:'mao-esquerda',x:80,y:49},
 {id:'torax',x:50,y:29},{id:'abdomen',x:50,y:40},{id:'costas',x:50,y:34},{id:'pelve',x:50,y:51},
 {id:'perna-direita',x:41,y:71},{id:'perna-esquerda',x:59,y:71},
 {id:'pe-direito',x:39,y:92},{id:'pe-esquerdo',x:61,y:92},
];
export function canReview(def:ToolDefinition,values:Values,config:Values):boolean{
 return def.rules.phases.includes('REVIEW')&&(def.code!=='DBT-002'||config.reviewEnabled===true&&values['05']==='nao'&&(def.version==='1.0'||values['05F']==='nao-ou-desproporcional')&&values['06']==='provavelmente-nao');
}
