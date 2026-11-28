// Reproducible technical translation of the reviewed v0.3 source. Clinical copy is copied verbatim.
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {URL} from 'node:url';
// Migrations may already be applied: refuse any divergent rewrite (checksums are enforced at deploy).
const writeMigration=(url,sql)=>{const lf=text=>text.replace(/\r\n/g,'\n');if(existsSync(url)&&lf(readFileSync(url,'utf8'))!==lf(sql))throw new Error(`Refusing to overwrite applied migration ${url.pathname.split('/').pop()}; publish a new forward migration instead.`);writeFileSync(url,sql);};
import {log} from 'node:console';
const root=new URL('../',import.meta.url),source=JSON.parse(readFileSync(new URL('catalog/library-v03.source.json',root),'utf8'));
const uuid=key=>{const h=createHash('sha256').update('acolira-library-v03:'+key).digest('hex');return `${h.slice(0,8)}-${h.slice(8,12)}-7${h.slice(13,16)}-8${h.slice(17,20)}-${h.slice(20,32)}`;};
const slug=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const text=(max=2000)=>({kind:'text',min:1,max}),num=(max=10)=>({kind:'number',min:0,max,integer:true}),bool={kind:'boolean'};
const choice=labels=>({kind:'choice',options:labels.split(';').map(label=>({id:slug(label.trim()),label:label.trim()}))});
const list=(item,min=0,max=5)=>({kind:'list',min,max,item,unique:true});
const field=(key,f,required=true)=>({key,required,field:f});
const obj=fields=>({kind:'object',fields,minFilled:0});
const ref=(key,source='answer')=>({kind:'reference',source,key});
const pred=(key,value,source='answer',op='eq')=>({source,key,op,...(value===undefined?{}:{value})});
const exists=key=>pred(key,undefined,'answer','exists');
const aliases={safety_ack:'single_choice',safety_choice:'single_choice',checklist:'multi_select',checklist_custom:'repeatable_text',repeatable_awareness:'repeatable_object',dynamic_multi_select:'dynamic_select',single_select_dynamic:'dynamic_select',timer_observe:'timer',card_view:'versioned_card'};
const ro=new Set(['source_context','info','info_action','transform_preview','compiled_summary','versioned_card','guided_sequence','breathing_pacer','timer','timer_optional','checkpoint']);
const domains='relações íntimas;família;amizades;trabalho/estudo;saúde e cuidado;lazer/criatividade;comunidade/contribuição;espiritualidade/sentido;outro';
const needs='vínculo/segurança;autonomia/competência;poder expressar sentimentos e necessidades;espontaneidade/prazer;limites realistas/autocontrole;outra necessidade;ainda não sei';
const modes=list(obj([field('id',text(100)),field('label',text(120))]),1,12);
const item=obj([field('id',text(100)),field('text',text(500))]);
const definitions=source.tools.map(t=>{
 const sg=t.code.startsWith('SG-'),code=t.code;
 const d={schemaVersion:1,code,name:t.name,slug:slug(t.name),version:'1.0',category:sg?'SELF_GUIDED':'THERAPEUTIC',usageLevel:sg?'SELF_GUIDED':['DBT-002','GES-003'].includes(code)?'CLINICIAN_SUPERVISED':'CLINICIAN_ASSIGNED',ownerType:'PLATFORM',estimatedDuration:t.metadata['Duração estimada']??({'SG-001':'1, 2 ou 5 min','SG-002':'No próprio ritmo','SG-003':'2 ou 5 min','SG-004':'3 ou 5 min','SG-005':'30 s, 1 ou 2 min'}[code]),description:t.description,source:{documentVersion:'0.3',sha256:source.sha256,blocks:t.sourceBlocks},approaches:sg?[]:[t.metadata['Abordagens relacionadas']],goals:(t.metadata.Objetivos??'').split(';').map(s=>s.trim()).filter(Boolean),topics:(t.metadata.Temas??'').split(';').map(s=>s.trim()).filter(Boolean),rules:{firstAssignmentInstruction:code==='DBT-002',requiresGuidance:['DBT-002','GES-003'].includes(code),phases:code==='TE-003'?['CREATE','USE']:['TCC-002','DBT-002'].includes(code)?['PLAN','REVIEW']:['MAIN'],artifact:code==='TE-003'},assignmentFields:[],defaults:{},steps:t.steps.map((s,order)=>{
  const type=aliases[s.component]??s.component;
  let answer=ro.has(type)?null:type==='scale'?num():type==='emotion_selector'?{kind:'emotion'}:type==='date_time'?{kind:'date_time'}:type==='preview_confirm'?bool:type==='repeatable_text'?list(text(500)):text(type==='short_text'?160:2000);
  return {id:uuid(code+':1.0:'+s.key),key:s.key,type,title:s.title,description:s.description,required:s.requiredSource==='Sim'||s.requiredSource==='Cond.',order,condition:null,config:{originalComponent:s.component,sourceLogic:s.logic,requiredSource:s.requiredSource,answer}};
 })};
 const step=k=>d.steps.find(s=>s.key===k);
 const answer=(k,v)=>{step(k).config.answer=v;};
 const cond=(k,...all)=>{step(k).condition={all};};
 const extra=(k,v)=>Object.assign(step(k).config,v);
 const config=(key,f,value)=>{d.assignmentFields.push(field(key,f,value!==undefined));if(value!==undefined)d.defaults[key]=value;};
 if(d.rules.requiresGuidance)config('priorGuidanceConfirmed',bool);
 if(sg){if(code!=='SG-002')answer('01',choice(step('01').description.replace(/\.$/,'')));if(code==='SG-001')extra('03',{timerSeconds:[60,120,300],interruptible:true});return d;}
 if(code==='TCC-001'){
  config('focus',text(160));cond('00A',pred('sourceEmotionalRecordId',undefined,'session','exists'));
  for(const k of ['00B','00C','00D'])cond(k,pred('sourceEmotionalRecordId',undefined,'session','missing'));
  answer('02',num(100));answer('07',num(100));
 }
 if(code==='TCC-002'){
  config('allowScheduling',bool,true);config('reviewBy',{kind:'date_time'});
  answer('01',choice('autocuidado;conexão;prazer/interesse;responsabilidade;movimento/ambiente;outro'));answer('03',choice('até 5 min;5-15 min;15-30 min;mais de 30 min'));
  cond('04',pred('allowScheduling',true,'config'));cond('08',exists('07'));
  answer('10',choice('sim;parcialmente;ainda não'));answer('11B',obj([field('pleasure',num(),false),field('accomplishment',num(),false)]));
  for(const k of ['10','11A','11B','12','13','14'])cond(k,pred('phase','REVIEW','session'));
  step('11A').condition.all.push(pred('10','ainda-nao'));step('11B').condition.all.push(pred('10',['sim','parcialmente'],'answer','in'));step('13').condition.all.push(exists('12'));
 }
 if(code==='TCC-003'){
  config('showMatrix',bool,true);answer('02',choice('há ações que dependem de mim;posso influenciar parte;quase tudo depende de fatores externos'));cond('02B',pred('02','quase-tudo-depende-de-fatores-externos'));
  answer('04',list(item,2,6));answer('05',obj([field('advantages',text(500),false),field('costs',text(500),false)]));extra('05',{repeatBy:'04'});cond('05',pred('showMatrix',true,'config'));answer('06',ref('04'));
 }
 if(code==='ACT-001'){
  config('timerSeconds',choice('20;30;60'),'30');extra('03',{sourceKeys:['01'],prefix:'Estou percebendo o pensamento de que: '});extra('04',{timerSeconds:[20,30,60],interruptible:true});answer('05',choice('ainda estou muito envolvido;consigo observar um pouco;consigo deixá-lo presente sem precisar agir por ele;outra percepção'));
 }
 if(code==='ACT-002'){
  config('domains',list(choice(domains),1,9),choice(domains).options.map(o=>o.id));answer('01',list(ref('domains','config'),1,2));answer('03',choice('direção;meta'));answer('06',choice('Hoje;próximos 3 dias;próxima semana;sem prazo'));
 }
 if(code==='ACT-003'){
  answer('02',list(text(500),0,6));answer('03',obj([field('away',list(text(500)),false),field('toward',list(text(500)),false)]));extra('03',{minCombinedItems:1});
 }
 if(code==='DBT-001'){
  config('timerSeconds',choice('30;60;90'),'60');answer('01',choice('sim;não consigo pausar neste momento'));for(const s of d.steps.slice(1))cond(s.key,pred('01','sim'));
  extra('05',{timerSeconds:[30,60,90],interruptible:true});answer('07',choice('esperar mais um pouco;pedir tempo;comunicar algo;sair da situação com segurança;usar outra ferramenta;outra ação'));
 }
 if(code==='DBT-002'){
  config('reviewEnabled',bool,true);answer('05',choice('sim;não;não tenho certeza'));cond('05B',pred('05',['sim','nao-tenho-certeza'],'answer','in'));answer('06',choice('provavelmente sim;provavelmente não;não sei'));cond('06',pred('05','nao'));
  answer('08',list(choice('postura corporal;tom de voz;permanecer na situação pelo tempo combinado;pedir apoio;dividir em passo menor;outro'),0,6));answer('11',choice('sim;parcialmente;não'));
  for(const k of ['07','08','09','10','11','12','13'])cond(k,pred('05','nao'),pred('06',['provavelmente-nao','nao-sei'],'answer','in'));
  for(const k of ['11','12','13'])step(k).condition.all.push(pred('reviewEnabled',true,'config'),pred('phase','REVIEW','session'));
 }
 if(code==='DBT-003'){
  config('title',text(160));config('negotiationEnabled',bool,true);answer('08',choice('sim;parcialmente;não;ainda não sei'));cond('08',pred('negotiationEnabled',true,'config'));cond('09',pred('negotiationEnabled',true,'config'),pred('08',['sim','parcialmente'],'answer','in'));extra('10',{sourceKeys:['02','03','04','05','09']});
 }
 if(code==='GES-001'){
  config('timerSeconds',choice('livre;120;180;300'),'livre');answer('02',list(obj([field('text',text(500)),field('tag',choice('corpo;ambiente;emoção;pensamento/imagem;impulso;outro'),false)]),3,12));extra('03',{timerSeconds:[0,120,180,300],interruptible:true});
 }
 if(code==='GES-002'){
  config('views',list(choice('FRONT;BACK'),1,2),['front','back']);
  const regions=choice('cabeça;pescoço;ombro esquerdo;ombro direito;braço esquerdo;braço direito;mão esquerda;mão direita;tórax;abdômen;costas;pelve;perna esquerda;perna direita;pé esquerdo;pé direito');
  answer('01',list(obj([field('id',text(100)),field('bodyRegionId',regions),field('view',ref('views','config'))]),1,8));
  answer('02',list(choice('tensão;pressão;calor;frio;peso;leveza;vazio;formigamento;movimento;outro'),1,3));for(const k of ['02','03','04'])extra(k,{repeatBy:'01'});
 }
 if(code==='GES-003'){
  config('rounds',choice('1;2'),'1');config('partA',text(160));config('partB',text(160));for(const k of ['06','07'])cond(k,pred('rounds','2','config'));answer('08',obj([field('partA',text(),false),field('partB',text(),false)]));
 }
 if(code==='TE-001'){
  d.assignmentFields.push(field('modes',modes));config('modeTerm',choice('modo;parte;estado'),'modo');answer('02',obj([field('primary',{kind:'emotion'}),field('secondary',list({kind:'emotion'},0,2),false)]));answer('04',list(ref('modes','config'),1,3));answer('06',choice('ceder/seguir o padrão;evitar/desconectar;reagir contra/compensar;outra;não sei'));answer('08',obj([field('shortTerm',text(),false),field('after',text(),false)]));
 }
 if(code==='TE-002'){
  config('needs',list(choice(needs),1,7),choice(needs).options.map(o=>o.id));answer('03',{...list(ref('needs','config'),1,2),exclusive:['ainda-nao-sei']});answer('05',choice('sim;talvez;não neste momento;não sei'));cond('06',pred('05',['sim','talvez'],'answer','in'));
 }
 if(code==='TE-003'){
  config('title',text(160));config('creationMode',choice('colaborativo;após orientação'),'colaborativo');config('initialTexts',obj(['C01','C02','C03','C04'].map(k=>field(k,text(),false))));
  for(const s of d.steps)cond(s.key,pred('phase',s.key.startsWith('C')?'CREATE':'USE','session'));
  answer('C05',list(item,0,5));answer('U03',obj([field('actionId',ref('C05','artifact'),false),field('other',text(160),false),field('keepReminder',bool,false)]));
 }
 return d;
});
writeFileSync(new URL('catalog/library-v03.json',root),JSON.stringify(definitions,null,2)+'\n');
// Catalog publication is migration-only; a retry verifies content instead of overwriting a published version.
const literal=s=>"'"+s.replaceAll("'","''")+"'";
let sql=`-- Generated by scripts/build-library.mjs from the exact DOCX extraction.\nCREATE FUNCTION care_private.seed_tools() RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $seed$\nDECLARE d jsonb; s jsonb; existing text; tid uuid; vid uuid; xid uuid; label text;\nBEGIN\n PERFORM pg_advisory_xact_lock(129124,12);\n`;
for(const d of definitions){
 const tid=uuid(d.code),vid=uuid(d.code+':1.0'),hash=createHash('sha256').update(JSON.stringify(d)).digest('hex');
 sql+=`\n d:=${literal(JSON.stringify(d))}::jsonb; tid:='${tid}'; vid:='${vid}';\n SELECT content_hash INTO existing FROM app.tool_versions WHERE id=vid;\n IF FOUND THEN\n  IF existing<>${literal(hash)} THEN RAISE EXCEPTION 'Published catalog differs: ${d.code}'; END IF;\n ELSE\n INSERT INTO app.tools(id,code,slug,name,category,usage_level,owner_type,status,estimated_duration) VALUES(tid,d->>'code',d->>'slug',d->>'name',d->>'category',d->>'usageLevel','PLATFORM','PUBLISHED',d->>'estimatedDuration');\n INSERT INTO app.tool_versions(id,tool_id,version,definition,content_hash) VALUES(vid,tid,'1.0',d,${literal(hash)});\n FOR s IN SELECT value FROM jsonb_array_elements(d->'steps') LOOP\n INSERT INTO app.tool_steps(id,tool_version_id,key,type,title,description,required,display_order,config,condition) VALUES((s->>'id')::uuid,vid,s->>'key',s->>'type',s->>'title',s->>'description',(s->>'required')::boolean,(s->>'order')::integer,s->'config',NULLIF(s->'condition','null'::jsonb));\n END LOOP;\n UPDATE app.tool_versions SET status='PUBLISHED',published_at=now() WHERE id=vid;\n END IF;\n`;
 for(const [kind,items] of [['approach',d.approaches],['goal',d.goals],['topic',d.topics]])for(const name of items){const table=kind==='approach'?'approaches':kind+'s',code=kind==='approach'?({'TCC':'TCC','ACT':'ACT','DBT':'DBT','Gestalt-terapia':'GESTALT','Terapia do Esquema':'SCHEMA_THERAPY'}[name]):slug(name);sql+=`INSERT INTO app.therapeutic_${table}(id,code,name) VALUES('${uuid(kind+':'+name)}',${literal(code)},${literal(name)}) ON CONFLICT DO NOTHING;\nINSERT INTO app.tool_${table}(tool_id,${kind}_id) VALUES(tid,'${uuid(kind+':'+name)}') ON CONFLICT DO NOTHING;\n`;}
}
sql+=`END $seed$;\nREVOKE ALL ON FUNCTION care_private.seed_tools() FROM PUBLIC,acolira_app;\nSELECT care_private.seed_tools();\n`;
writeMigration(new URL('migrations/0015_official_library.up.sql',root),sql);
writeMigration(new URL('migrations/0015_official_library.down.sql',root),`-- Published versions and patient history remain intact; rollback removes only the seeder.\nDROP FUNCTION care_private.seed_tools();\n`);
log(`Generated ${definitions.length} tools / ${definitions.reduce((n,d)=>n+d.steps.length,0)} steps`);


