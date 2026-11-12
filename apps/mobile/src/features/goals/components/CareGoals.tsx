import Ionicons from "@expo/vector-icons/Ionicons";
import { GoalEvolution } from "@/features/goals/components/GoalEvolution";
import { GoalDailyCheckin, GoalWeeklyOverview, isCheckinGoal } from "@/features/goals/components/GoalDailyCheckin";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api } from "@/lib/api";
import { paletteForTheme, defaultSpacePalette, type SpacePalette } from "@/features/professional-space/model/professional-space";
import type { AccentTheme, CareGoal, ProfessionalSpace } from "@/lib/types";
import { useProfessionalSpace } from "@/providers/professional-space-provider";
import { colors } from "@/theme/tokens";
import { Button, Card, ErrorText, Loading } from "@/shared/ui";
import { GOAL_VISUALS, GoalVisualIcon } from "@/features/goals/model/goal-visuals";
import { timesPerWeek } from "@/features/goals/model/frequency-text";

type Visual = NonNullable<CareGoal["visual"]>;
type Tracking = "QUALITATIVE" | "QUANTITATIVE" | "FREQUENCY" | "ACTION" | "BEHAVIORAL";
const labels: Record<CareGoal["status"], string> = {
  PROPOSED: "Aguardando aceite", ACTIVE: "Em acompanhamento", COMPLETED: "Concluída", DECLINED: "Recusada", WITHDRAWN: "Compartilhamento retirado",
};
const outcomes = [
  { id: "PRACTICED", label: "Consegui praticar", icon: "checkmark-circle-outline" },
  { id: "DIFFICULT", label: "Tive dificuldades", icon: "cloud-outline" },
  { id: "NOT_TODAY", label: "Não consegui hoje", icon: "close-circle-outline" },
] as const;
const dateBR = (iso: string) => new Date(iso).toLocaleDateString("pt-BR");
function isoFromBR(s: string): string | null {
  if (!s.trim()) return null;
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s.trim());
  if (!match) throw new Error("Use DD/MM/AAAA nas datas.");
  const date = new Date(Date.UTC(Number(match[3]), Number(match[2]) - 1, Number(match[1])));
  if (Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== `${match[3]}-${match[2]}-${match[1]}`) throw new Error("Confira as datas informadas.");
  return date.toISOString().slice(0, 10);
}
function numeric(s: string): number | null {
  if (!s.trim()) return null;
  if (!/^-?\d+(?:[,.]\d+)?$/.test(s.trim())) throw new Error("Digite valores numéricos válidos.");
  const n = Number(s.replace(",", "."));
  if (!Number.isFinite(n) || n < -1000000 || n > 1000000) throw new Error("Valor fora do intervalo permitido.");
  return n;
}
function Input({ title, value, set, placeholder, multiline, maxLength = 500, keyboardType = "default", editable = true, palette = defaultSpacePalette }: {
  title: string; value: string; set(s: string): void; placeholder?: string; multiline?: boolean; maxLength?: number; keyboardType?: "default" | "numeric"; editable?: boolean; palette?: SpacePalette;
}) {
  const [focused,setFocused]=useState(false);
  return <View style={styles.field}><Text style={styles.label}>{title}</Text><TextInput
    accessibilityLabel={title} value={value} onChangeText={set} placeholder={placeholder} placeholderTextColor="#88928F"
    multiline={multiline} maxLength={maxLength} keyboardType={keyboardType} editable={editable} onFocus={()=>setFocused(true)} onBlur={()=>setFocused(false)}
    style={[styles.input, multiline && styles.multi, {borderColor:focused?palette.strong:palette.border}, !editable && {backgroundColor:palette.faint}]} textAlignVertical={multiline ? "top" : "center"} autoCorrect
  />{maxLength <= 500 && keyboardType === "default" && <Text style={styles.counter}>{value.length}/{maxLength}</Text>}</View>;
}
function GoalEditor({ patientId, close, saved, palette, goal }: { patientId: string; close(): void; saved(): void; palette: SpacePalette; goal: CareGoal | null }) {
  const {width}=useWindowDimensions();
  const compact=width<390;
  const scroll=useRef<ScrollView>(null);
  const locked=goal?.status==="ACTIVE";
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [title, setTitle] = useState(goal?.title??"");
  const [measurement, setMeasurement] = useState(goal?.measurement??"");
  const [guidance, setGuidance] = useState(goal?.guidance??"");
  const [visual, setVisual] = useState<Visual>(goal?.visual??"MEDITATION");
  const [trackingType, setTrackingType] = useState<Tracking>(goal?.trackingType??(goal?"QUANTITATIVE":"FREQUENCY"));
  const [unit, setUnit] = useState(goal?.unit??"");
  const [frequencyTarget,setFrequencyTarget]=useState(goal?.frequencyTarget??3);
  const [baseline, setBaseline] = useState(goal?.baseline?.toString()??"");
  const [target, setTarget] = useState(goal?.target?.toString()??"");
  const [startDate, setStartDate] = useState(goal?.startDate?.split("-").reverse().join("/")??"");
  const [reviewDate, setReviewDate] = useState(goal?.reviewDate?.split("-").reverse().join("/")??"");
  const [busy, setBusy] = useState(false);
  const savingRef = useRef(false);
  const [error, setError] = useState("");

  useEffect(()=>{scroll.current?.scrollTo({y:0,animated:false});},[step]);

  function next() {
    setError("");
    if (step === 1) {
      if (title.trim().length < 2 || measurement.trim().length < 2) { setError("Preencha o título e o objetivo da meta."); return; }
      setStep(2); return;
    }
    if (step === 2) {
      try {
        if (trackingType === "QUANTITATIVE" && !unit.trim()) throw new Error("Defina a unidade para o acompanhamento quantitativo.");
        if (trackingType === "QUANTITATIVE") { numeric(baseline); numeric(target); }
        const start = isoFromBR(startDate), review = isoFromBR(reviewDate);
        if (start && review && review < start) throw new Error("A revisão não pode ocorrer antes do início.");
        setStep(3);
      } catch (e) { setError(e instanceof Error ? e.message : "Confira os campos."); }
    }
  }
  async function submit() {
    if (savingRef.current) return;
    savingRef.current = true;
    setError(""); setBusy(true);
    try {
      await api(`/psychologist/patients/${patientId}/goals${goal?`/${goal.id}`:""}`, { method: goal?"PATCH":"POST", body: JSON.stringify({
        ...(goal?{expectedVersion:goal.version}:{}),
        title: title.trim(), measurement: measurement.trim(), guidance: guidance.trim(), visual,
        trackingType,
        unit: trackingType !== "QUANTITATIVE" ? "" : unit.trim(),
        frequencyTarget:trackingType==="FREQUENCY"?frequencyTarget:null,
        baseline: trackingType !== "QUANTITATIVE" ? null : numeric(baseline),
        target: trackingType !== "QUANTITATIVE" ? null : numeric(target),
        startDate: isoFromBR(startDate), reviewDate: isoFromBR(reviewDate),
      }) });
      saved();
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível salvar a meta."); }
    finally { savingRef.current = false; setBusy(false); }
  }
  function cancel() {
    if (busy) return;
    if (title || measurement || guidance) Alert.alert("Descartar alterações?", "O conteúdo não salvo será perdido.", [{text:"Continuar editando",style:"cancel"},{text:"Descartar",style:"destructive",onPress:close}]);
    else close();
  }
  return <Modal visible animationType="slide" onRequestClose={cancel}>
    <SafeAreaView style={[styles.safe,{backgroundColor:palette.faint}]}><KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={styles.modalHeader}>
        <Pressable accessibilityRole="button" accessibilityLabel={step>1?"Voltar à etapa anterior":"Fechar editor"} disabled={busy} onPress={step > 1 ? () => setStep((step - 1) as 1 | 2) : cancel} style={styles.headerAction}><Ionicons name="arrow-back" size={24} color={palette.strong} /></Pressable>
        <Text style={styles.modalTitle}>{goal?"Editar meta":"Nova meta"}</Text>
        <Pressable accessibilityRole="button" disabled={busy} onPress={cancel} style={[styles.cancel, { backgroundColor: palette.soft }]}><Text style={{color:palette.strong,fontWeight:"700"}}>Cancelar</Text></Pressable>
      </View>
      <View style={styles.steps}>{["Detalhes","Acompanhamento","Revisão"].map((label, i) => <View key={label} style={styles.step}><View style={[styles.stepCircle, { backgroundColor: step === i+1 ? palette.strong : colors.surface, borderColor:palette.border }]}><Text style={{color:step===i+1?colors.textOnAction:colors.textMuted}}>{i+1}</Text></View><Text style={[styles.stepName,step===i+1&&{color:palette.strong,fontWeight:"800"}]}>{label}</Text></View>)}</View>
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
        <View pointerEvents={busy?"none":"auto"} style={{gap:16}}>
        {step === 1 && <View style={[styles.section,{borderColor:palette.border}]}>
          <View style={styles.sectionHeader}><View style={[styles.sectionGlyph,{backgroundColor:palette.soft}]}><Ionicons name="locate-outline" size={25} color={palette.strong}/></View><View style={{flex:1}}><Text style={styles.sectionTitle}>Detalhes da meta</Text><Text style={styles.hint}>Defina o objetivo e as orientações para o paciente.</Text></View></View>
          <Input editable={!busy} palette={palette} title="Título da meta *" value={title} set={setTitle} maxLength={80} placeholder="Ex.: Meditar"/>
          <Input palette={palette} editable={!busy&&!locked} title="Objetivo *" value={measurement} set={setMeasurement} maxLength={300} multiline placeholder="O que você deseja trabalhar com esta meta?"/>
          <Input editable={!busy} palette={palette} title="Orientações para o paciente (opcional)" value={guidance} set={setGuidance} maxLength={500} multiline placeholder="Sugestões e orientações práticas"/>
          <Text style={styles.label}>Ícone da meta</Text>
          <View style={styles.visuals}>{GOAL_VISUALS.map(item => <Pressable key={item.id} accessibilityRole="radio" accessibilityState={{checked: visual===item.id}} accessibilityLabel={item.label} onPress={()=>setVisual(item.id)} style={[styles.visual,{backgroundColor:item.background,borderColor:visual===item.id?palette.strong:palette.border}]}><Ionicons name={item.icon} size={25} color={item.color} accessible={false} importantForAccessibility="no" /></Pressable>)}</View>

          {locked && <Text style={[styles.noticeText,{color:palette.strong,backgroundColor:palette.faint}]}>O objetivo e a medida são preservados após o aceite. Para mudar o acompanhamento, proponha uma nova meta.</Text>}
        </View>}
        {step === 2 && <View style={[styles.section,{borderColor:palette.border}]}>
          <View style={styles.sectionHeader}><Ionicons name="options-outline" size={24} color={palette.strong}/><View style={{flex:1}}><Text style={styles.sectionTitle}>Tipo de acompanhamento</Text><Text style={styles.hint}>Como o paciente poderá registrar a experiência?</Text></View></View>
          <View style={[styles.modeRow,compact&&styles.stacked]}>
            {([{id:"QUALITATIVE",title:"Qualitativo",text:"Registre como foi a experiência, sem números.",icon:"chatbubble-outline"},{id:"QUANTITATIVE",title:"Quantitativo",text:"Registre uma medida com unidade definida.",icon:"stats-chart-outline"}] as const).map(m => <Pressable key={m.id} accessibilityRole="radio" accessibilityState={{selected:trackingType===m.id}} disabled={locked||busy} onPress={()=>setTrackingType(m.id)} style={[styles.mode,{borderColor: trackingType===m.id?palette.strong:colors.border,backgroundColor:trackingType===m.id?palette.faint:colors.surface}]}><Ionicons name={m.icon} color={palette.strong} size={25}/><Text style={styles.modeTitle}>{m.title}</Text><Text style={styles.hint}>{m.text}</Text><Ionicons name={trackingType===m.id?"radio-button-on":"radio-button-off"} color={palette.strong} size={19}/></Pressable>)}
          </View>
          {trackingType === "FREQUENCY" && <View style={{gap:8}}><Text style={styles.label}>Quantas vezes por semana?</Text><View style={{flexDirection:"row",flexWrap:"wrap",gap:7}}>{[1,2,3,4,5,6,7].map(day=><Pressable key={day} disabled={locked||busy} accessibilityRole="radio" accessibilityState={{selected:frequencyTarget===day}} onPress={()=>setFrequencyTarget(day)} style={{borderWidth:1,borderColor:frequencyTarget===day?palette.strong:palette.border,backgroundColor:frequencyTarget===day?palette.soft:colors.surface,borderRadius:12,paddingHorizontal:14,paddingVertical:12}}><Text style={{color:palette.strong,fontWeight:"700"}}>{day}</Text></Pressable>)}</View><Text style={styles.hint}>Um check-in por data, sem aumentar contadores manualmente.</Text></View>}
          {trackingType === "QUANTITATIVE" && <View style={{gap:12}}>
            <Input palette={palette} editable={!busy&&!locked} title="Unidade de medida *" value={unit} set={setUnit} maxLength={40} placeholder="Ex.: minutos por dia"/>
            <View style={[styles.double,compact&&styles.stacked]}><View style={{flex:1}}><Input palette={palette} editable={!busy&&!locked} title="Referência (opcional)" value={baseline} set={setBaseline} keyboardType="numeric" placeholder="Ex.: 0"/></View><View style={{flex:1}}><Input palette={palette} editable={!busy&&!locked} title="Meta combinada (opcional)" value={target} set={setTarget} keyboardType="numeric" placeholder="Ex.: 10"/></View></View>
            <Text style={styles.hint}>Medidas não representam avaliação clínica automática.</Text>
          </View>}
          <View style={styles.line}/>
          <View style={styles.sectionHeader}><Ionicons name="calendar-outline" size={23} color={palette.strong}/><View style={{flex:1}}><Text style={styles.sectionTitle}>Período (opcional)</Text><Text style={styles.hint}>Datas de referência para organização da meta.</Text></View></View>
          <View style={[styles.double,compact&&styles.stacked]}><View style={{flex:1}}><Input editable={!busy} palette={palette} title="Início" value={startDate} set={setStartDate} placeholder="DD/MM/AAAA" maxLength={10}/></View><View style={{flex:1}}><Input editable={!busy} palette={palette} title="Revisão" value={reviewDate} set={setReviewDate} placeholder="DD/MM/AAAA" maxLength={10}/></View></View>
          <Text style={styles.hint}>A data de revisão é apenas uma referência. Não conclui a meta automaticamente.</Text>
        </View>}
        {step === 3 && <View style={[styles.section,{borderColor:palette.border}]}>
          <View style={styles.sectionHeader}><Ionicons name="checkmark-done-outline" size={25} color={palette.strong}/><View style={{flex:1}}><Text style={styles.sectionTitle}>{goal?"Revise as alterações":"Revise sua proposta"}</Text><Text style={styles.hint}>{goal?"Confira as informações antes de salvar.":"O paciente precisa aceitar antes de compartilhar registros."}</Text></View></View>
          <View style={styles.reviewRow}><GoalVisualIcon visual={visual} badgeSize={52} size={26}/><View style={{flex:1}}><Text style={styles.goalTitle}>{title}</Text><Text style={styles.hint}>{measurement}</Text></View></View>
          {!!guidance && <><Text style={styles.label}>Orientações</Text><Text style={styles.reviewCopy}>{guidance}</Text></>}
          <View style={styles.line}/><Text style={styles.label}>Acompanhamento</Text><Text style={styles.reviewCopy}>{trackingType === "FREQUENCY" ? `Frequência — ${frequencyTarget} dias/semana` : trackingType === "ACTION" ? "Ação pontual — check-in" : trackingType === "BEHAVIORAL" ? "Prática comportamental — check-in" : trackingType === "QUALITATIVE" ? "Qualitativo — relatos de experiência" : `Quantitativo — ${unit}`}</Text>
          {trackingType === "QUANTITATIVE" && (baseline.trim() || target.trim()) ? <Text style={styles.hint}>Referência: {baseline||"—"} · Meta: {target||"—"}</Text> : null}
          {(startDate || reviewDate) && <Text style={styles.hint}>Início: {startDate||"—"} · Revisão: {reviewDate||"—"}</Text>}
          <View style={[styles.notice,{backgroundColor:palette.faint,borderColor:palette.border}]}><Ionicons name="shield-checkmark-outline" size={22} color={palette.strong}/><Text style={[styles.hint,{flex:1}]}>{goal?"O histórico e o estado de compartilhamento serão preservados.":"A proposta será enviada somente ao paciente vinculado. Os registros poderão ser compartilhados após o aceite."}</Text></View>
        </View>}
        {error ? <ErrorText message={error}/> : null}
        </View>
      </ScrollView>
      <View style={[styles.modalFooter,{backgroundColor:palette.faint,borderTopColor:palette.border}]}><Pressable accessibilityRole="button" disabled={busy} onPress={() => step === 3 ? void submit() : next()} style={[styles.saveButton,{backgroundColor:palette.strong,opacity:busy ? 0.65 : 1}]}><Text style={styles.saveText}>{busy?"Salvando…":step===3?(goal?"Salvar alterações":"Propor meta"):"Próximo"}</Text><Ionicons name={step===3?"checkmark":"arrow-forward"} size={20} color={colors.textOnAction} /></Pressable></View>
    </KeyboardAvoidingView></SafeAreaView>
  </Modal>;
}

type GoalFilter="ALL"|"ACTIVE"|"PROPOSED"|"COMPLETED";
const filterLabels:Record<GoalFilter,string>={ALL:"Todas",ACTIVE:"Em acompanhamento",PROPOSED:"Pendentes de aceite",COMPLETED:"Concluídas"};

/**
 * `accent` permite à tela da psicóloga repassar a paleta já confirmada (sem flash de cor).
 * `filterable` exibe filtros por status apenas quando há mais de um status presente.
 */
export function CareGoals({patientId,filterable=false,accent}:{patientId?:string;filterable?:boolean;accent?:{strong:string;soft:string;pressed?:string;faint?:string;border?:string}}) {
  const [filter,setFilter]=useState<GoalFilter>("ALL");
  const [goals,setGoals] = useState<CareGoal[]>([]),[error,setError]=useState(""),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false);
  const patientSpace=useProfessionalSpace();
  const [editor,setEditor]=useState<CareGoal | "new" | null>(null),[theme,setTheme]=useState<AccentTheme | null>(null);
  const [accentHex,setAccentHex]=useState<string | null>(null);
  const mutationRef=useRef(false);
  const [draft,setDraft]=useState<Record<string,string>>({});
  const [outcome,setOutcome]=useState<Record<string,"PRACTICED"|"DIFFICULT"|"NOT_TODAY">>({});
  const [note,setNote]=useState<Record<string,string>>({});
  const load=useCallback(async()=>{
    setLoading(true);setGoals([]);setError("");
    try { setGoals(await api<CareGoal[]>(patientId?`/psychologist/patients/${patientId}/goals`:"/care-goals")); }
    catch(e) {setError(e instanceof Error?e.message:"Não foi possível carregar as metas.");}
    finally {setLoading(false);}
  },[patientId]);
  useEffect(()=>{void load();},[load]);
  const accentStrong=accent?.strong,accentSoft=accent?.soft;
  useEffect(()=>{setTheme(null);setAccentHex(null);if(!patientId||accentStrong)return;let live=true;void api<ProfessionalSpace>("/me/professional-space").then(s=>{if(live){setTheme(s.enabled&&s.active?s.accentTheme:null);setAccentHex(s.enabled&&s.active&&s.customColorEnabled?s.accentHex??null:null);}}).catch(()=>{});return()=>{live=false;};},[patientId,accentStrong]);
  async function mutate(path:string,method:"POST"|"PATCH",body:unknown) {
    if(mutationRef.current)return;
    mutationRef.current=true;
    setBusy(true);setError("");
    try {await api(path,{method,body:JSON.stringify(body)});await load();setDraft({});setOutcome({});setNote({});}
    catch(e){setError(e instanceof Error?e.message:"Não foi possível concluir.");}
    finally {mutationRef.current=false;setBusy(false);}
  }
  const palette:SpacePalette=accentStrong&&accentSoft?{...defaultSpacePalette,strong:accentStrong,pressed:accent?.pressed??accentStrong,soft:accentSoft,faint:accent?.faint??accentSoft,...(accent?.border?{border:accent.border}:{})}:patientId?paletteForTheme(theme,accentHex):patientSpace.palette;
  const present=(["ACTIVE","PROPOSED","COMPLETED"] as const).filter(status=>goals.some(g=>g.status===status));
  const showFilters=filterable&&present.length>1;
  const visibleGoals=showFilters&&filter!=="ALL"?goals.filter(g=>g.status===filter):goals;
  return <View style={{gap:13}}>
    {patientId && <View style={styles.toolbar}><View style={{flex:1}}><Text style={styles.sectionTitle}>Metas do acompanhamento</Text><Text style={styles.hint}>Objetivos propostos para este paciente.</Text></View><Pressable accessibilityRole="button" onPress={()=>setEditor("new")} style={[styles.newButton,{backgroundColor:palette.strong}]}><Ionicons name="add" color={colors.textOnAction} size={17}/><Text style={{color:colors.textOnAction,fontWeight:"700"}}>Nova meta</Text></Pressable></View>}
    {!patientId && !loading && goals.length===0 && !error ? null : <Card><Text style={styles.sectionTitle}>{patientId?"Metas propostas":"Metas de acompanhamento"}</Text>{loading?<Loading color={accentStrong}/>:null}{error?<ErrorText message={error}/>:null}
      {!loading && !goals.length ? <Text style={styles.hint}>Nenhuma meta disponível.</Text> : null}
      {showFilters?<ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel="Filtrar metas por status"><View style={styles.filters}>{(["ALL",...present] as GoalFilter[]).map(value=>{const selected=filter===value;const count=value==="ALL"?goals.length:goals.filter(g=>g.status===value).length;return <Pressable key={value} accessibilityRole="button" accessibilityState={{selected}} hitSlop={{top:4,bottom:4,left:2,right:2}} onPress={()=>setFilter(value)} style={[styles.filterChip,{borderColor:selected?palette.strong:colors.border,backgroundColor:selected?palette.faint:colors.surface}]}><Text style={[styles.filterText,{color:selected?palette.strong:colors.textMuted}]}>{filterLabels[value]} · {count}</Text></Pressable>;})}</View></ScrollView>:null}
      {visibleGoals.map(g=>{const checkinGoal=isCheckinGoal(g);const qualitative=g.trackingType==="QUALITATIVE";const selected=outcome[g.id];const recent=g.observations[0];return <View key={g.id} style={styles.goalBlock}>
        <View style={styles.goalHead}><GoalVisualIcon visual={g.visual} size={23} badgeSize={44}/><View style={{flex:1}}><Text style={styles.goalTitle}>{g.title}</Text><Text style={styles.hint}>{labels[g.status]}</Text></View></View>
        {patientId && (g.status==="PROPOSED"||g.status==="ACTIVE") && <Pressable accessibilityRole="button" accessibilityLabel={`Editar meta ${g.title}`} disabled={busy} onPress={()=>setEditor(g)} style={[styles.editButton,{backgroundColor:palette.faint,borderColor:palette.border}]}><Ionicons name="create-outline" size={18} color={palette.strong}/><Text style={{color:palette.strong,fontWeight:"700"}}>Editar meta</Text></Pressable>}
        <Text style={styles.reviewCopy}>{g.measurement}</Text>
        {!!g.guidance && <Text style={styles.hint}>{g.guidance}</Text>}
        <Text style={styles.hint}>{g.trackingType==="FREQUENCY"?`Meta: ${timesPerWeek(g.frequencyTarget??0)}`:g.trackingType==="ACTION"?"Ação pontual":g.trackingType==="BEHAVIORAL"?"Acompanhamento de tentativas e oportunidades":qualitative?"Acompanhamento qualitativo":`Medida: ${g.unit}`}</Text>
        {!qualitative&&!checkinGoal&&(g.baseline!==null||g.target!==null) && <Text style={styles.hint}>Referência: {g.baseline??"—"} · Meta: {g.target??"—"}</Text>}
        {patientId && checkinGoal && <GoalWeeklyOverview goal={g} palette={palette}/>}
        {patientId && <GoalEvolution goal={g} palette={palette}/> }
        {recent && <Text style={styles.hint}>{g.observations.length} registro(s) · último em {dateBR(recent.createdAt)}</Text>}
        {patientId ? <GoalMobileRecords goal={g} palette={palette} /> : g.observations.slice(0,3).map(o=> <Text key={o.id} style={styles.hint}>{dateBR(o.createdAt)}: {"kind" in o ? `${(o.kind==="CHECKIN"?({DONE:"Consegui",PARTIAL:"Parcialmente",NOT_DONE:"Não consegui",NO_OPPORTUNITY:"Sem oportunidade"} as const)[o.outcome]:outcomes.find(x=>x.id===o.outcome)?.label??o.outcome)}${o.note?` · ${o.note}`:""}` : `${o.value} ${g.unit}`}</Text>)}
        {!patientId&&g.status==="PROPOSED"&&<><Button accentColor={palette.strong} disabled={busy} onPress={()=>void mutate(`/care-goals/${g.id}`,"PATCH",{status:"ACTIVE",expectedVersion:g.version})}>Aceitar e compartilhar</Button><Button accentColor={palette.strong} disabled={busy} variant="secondary" onPress={()=>void mutate(`/care-goals/${g.id}`,"PATCH",{status:"DECLINED",expectedVersion:g.version})}>Recusar</Button></>}
        {!patientId&&g.status==="ACTIVE"&&(checkinGoal?<GoalDailyCheckin goal={g} palette={palette} disabled={busy} onSaved={load}/>:qualitative?<View style={{gap:8}}>
          <Text style={styles.label}>Como foi sua experiência?</Text>
          <View style={styles.outcomeRow}>{outcomes.map(o=><Pressable key={o.id} accessibilityRole="radio" accessibilityState={{selected:selected===o.id}} onPress={()=>setOutcome({...outcome,[g.id]:o.id})} style={[styles.outcomeChip,{borderColor:selected===o.id?palette.strong:colors.border,backgroundColor:selected===o.id?palette.faint:colors.surface}]}><Ionicons name={o.icon} size={20} color={palette.strong}/><Text style={styles.hint}>{o.label}</Text></Pressable>)}</View>
          <Input palette={palette} title="Como foi? (opcional)" value={note[g.id]??""} set={v=>setNote({...note,[g.id]:v})} maxLength={500} multiline placeholder="Escreva se desejar…"/>
          <Button accentColor={palette.strong} disabled={busy||!selected} onPress={()=>void mutate(`/care-goals/${g.id}/observations`,"POST",{kind:"QUALITATIVE",outcome:selected,note:note[g.id]?.trim()||null})}>Salvar experiência</Button>
        </View>:<View style={{gap:8}}><Input palette={palette} title={`Valor observado (${g.unit})`} value={draft[g.id]??""} set={v=>setDraft({...draft,[g.id]:v})} keyboardType="numeric"/><Button accentColor={palette.strong} disabled={busy||!draft[g.id]?.trim()} onPress={()=>{try{const value=numeric(draft[g.id]??"");if(value===null)return;void mutate(`/care-goals/${g.id}/observations`,"POST",{value});}catch(e){setError(e instanceof Error?e.message:"Valor inválido");}}}>Registrar medida</Button></View>)}
        {!patientId&&(g.status==="ACTIVE"||g.status==="COMPLETED")&&<Button accentColor={palette.strong} disabled={busy} variant="secondary" onPress={()=>Alert.alert("Retirar compartilhamento?","Os registros deixarão de ser compartilhados. Esta ação não apaga o histórico do paciente.",[{text:"Cancelar",style:"cancel"},{text:"Retirar",style:"destructive",onPress:()=>void mutate(`/care-goals/${g.id}`,"PATCH",{status:"WITHDRAWN",expectedVersion:g.version})}])}>Retirar compartilhamento</Button>}
        {patientId&&g.status==="ACTIVE"&&<Button accentColor={palette.strong} disabled={busy} variant="secondary" onPress={()=>Alert.alert("Concluir meta?","A meta será marcada como concluída, sem atribuir uma pontuação ao paciente.",[{text:"Cancelar",style:"cancel"},{text:"Concluir",onPress:()=>void mutate(`/care-goals/${g.id}`,"PATCH",{status:"COMPLETED",expectedVersion:g.version})}])}>Concluir meta</Button>}
      </View>;})}
    </Card>}
    {patientId&&editor&&<GoalEditor key={editor==="new"?"new":editor.id} patientId={patientId} goal={editor==="new"?null:editor} palette={palette} close={()=>setEditor(null)} saved={()=>{setEditor(null);void load();}}/>}
  </View>;
}

/** Histórico paginado exclusivamente dos registros já autorizados pela API. */
function GoalMobileRecords({goal,palette}:{goal:CareGoal;palette:{strong:string;border:string;faint:string}}) {
  const [page,setPage]=useState(1);
  const size=5;
  const all=[...goal.observations].sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
  if(!all.length)return null;
  const last=Math.max(1,Math.ceil(all.length/size));const shown=Math.min(page,last);
  const value=(o:CareGoal["observations"][number])=>"kind" in o
    ? o.kind==="CHECKIN" ? ({DONE:"Consegui",PARTIAL:"Parcialmente",NOT_DONE:"Não consegui",NO_OPPORTUNITY:"Sem oportunidade"} as const)[o.outcome] : ({PRACTICED:"Consegui praticar",DIFFICULT:"Tive dificuldades",NOT_TODAY:"Não consegui hoje"} as const)[o.outcome]
    : `${o.value} ${goal.unit}`;
  return <View style={{gap:7}}>
    <Text style={{fontSize:12,fontWeight:"700",color:colors.text}}>Histórico ({all.length})</Text>
    {all.slice((shown-1)*size,shown*size).map(o=><View key={o.id} style={{paddingVertical:7,borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:palette.border}}><Text style={{fontSize:12,color:colors.text}}>{value(o)} · {dateBR(o.createdAt)}</Text>{"kind" in o && o.note?<Text style={{fontSize:11,color:colors.textMuted,lineHeight:18}}>{o.note}</Text>:null}</View>)}
    {last>1&&<View style={{flexDirection:"row",justifyContent:"space-between",alignItems:"center",gap:9}}>
      <Pressable accessibilityRole="button" disabled={shown===1} onPress={()=>setPage(shown-1)} style={{minHeight:44,justifyContent:"center",opacity:shown===1?.4:1}}><Text style={{color:palette.strong,fontWeight:"700"}}>Anterior</Text></Pressable>
      <Text style={{fontSize:11,color:colors.textMuted}}>Página {shown} de {last}</Text>
      <Pressable accessibilityRole="button" disabled={shown===last} onPress={()=>setPage(shown+1)} style={{minHeight:44,justifyContent:"center",opacity:shown===last?.4:1}}><Text style={{color:palette.strong,fontWeight:"700"}}>Próxima</Text></Pressable>
    </View>}
  </View>;
}

const styles=StyleSheet.create({
  filters:{flexDirection:"row",gap:8,paddingVertical:4},filterChip:{minHeight:36,paddingHorizontal:12,borderRadius:999,borderWidth:1,justifyContent:"center"},filterText:{fontSize:12,fontWeight:"700"},
  sectionGlyph:{width:48,height:48,borderRadius:24,alignItems:"center",justifyContent:"center"},
  stacked:{flexDirection:"column"},
  editButton:{alignSelf:"flex-start",flexDirection:"row",alignItems:"center",gap:7,padding:10,borderRadius:12,borderWidth:1},
  noticeText:{padding:14,borderRadius:14,fontSize:13,lineHeight:21},
  safe:{flex:1,backgroundColor:"#F7FAF8"}, modalHeader:{width:"100%",maxWidth:720,alignSelf:"center",flexDirection:"row",alignItems:"center",paddingHorizontal:18,paddingVertical:15,gap:10},headerAction:{width:34,height:38,justifyContent:"center"},modalTitle:{flex:1,fontSize:22,fontWeight:"800",letterSpacing:-0.3,color:colors.text},cancel:{borderRadius:22,paddingHorizontal:14,paddingVertical:10},
  steps:{width:"100%",maxWidth:720,alignSelf:"center",flexDirection:"row",justifyContent:"space-around",paddingVertical:15,paddingHorizontal:15},step:{alignItems:"center",gap:7},stepCircle:{borderWidth:1,width:34,height:34,borderRadius:17,alignItems:"center",justifyContent:"center"},stepName:{fontSize:12,color:colors.textMuted},body:{padding:16,paddingBottom:36,gap:14,width:"100%",maxWidth:720,alignSelf:"center"},
  section:{borderWidth:1,borderColor:colors.border,borderRadius:19,backgroundColor:colors.surface,padding:18,gap:16},sectionHeader:{flexDirection:"row",alignItems:"center",gap:12},sectionTitle:{fontSize:18,fontWeight:"800",color:colors.text,lineHeight:25,flexShrink:1},hint:{fontSize:13,lineHeight:20,color:colors.textMuted},field:{gap:7,flex:1},label:{fontSize:13,fontWeight:"700",color:colors.text,lineHeight:20},input:{minHeight:52,borderRadius:13,borderWidth:1,borderColor:colors.border,padding:14,backgroundColor:colors.surface,fontSize:15,color:colors.text},multi:{minHeight:105,paddingBottom:24},counter:{fontSize:11,color:colors.textMuted,textAlign:"right"},
  visuals:{flexDirection:"row",flexWrap:"wrap",gap:9},visual:{width:52,height:52,borderRadius:14,borderWidth:1.5,alignItems:"center",justifyContent:"center"},modeRow:{flexDirection:"row",flexWrap:"wrap",gap:9},mode:{flexBasis:"47%",flexGrow:1,minWidth:0,borderWidth:1.5,borderRadius:16,padding:14,gap:10,minHeight:108,justifyContent:"center"},modeTitle:{fontSize:14,fontWeight:"800",color:colors.text,lineHeight:20},double:{flexDirection:"row",flexWrap:"wrap",gap:10},line:{height:1,backgroundColor:colors.border},reviewRow:{flexDirection:"row",gap:15,alignItems:"center"},goalTitle:{fontSize:17,fontWeight:"800",color:colors.text,lineHeight:24},reviewCopy:{fontSize:14,lineHeight:22,color:colors.text},notice:{borderWidth:1,borderRadius:15,padding:12,flexDirection:"row",gap:10},modalFooter:{width:"100%",maxWidth:720,alignSelf:"center",padding:16,borderTopWidth:1,borderTopColor:colors.border,backgroundColor:"#F7FAF8"},saveButton:{borderRadius:15,minHeight:53,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:10},saveText:{fontSize:16,fontWeight:"800",color:colors.textOnAction},
  toolbar:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:10,flexWrap:"wrap",paddingVertical:6},newButton:{flexDirection:"row",alignItems:"center",justifyContent:"center",gap:6,borderRadius:14,paddingVertical:13,paddingHorizontal:16,minHeight:48},goalBlock:{gap:13,padding:17,borderWidth:1,borderColor:colors.border,borderRadius:19,backgroundColor:colors.surface},goalHead:{flexDirection:"row",gap:12,alignItems:"center",paddingBottom:4},outcomeRow:{flexDirection:"row",flexWrap:"wrap",gap:7},outcomeChip:{padding:12,borderWidth:1,borderRadius:14,alignItems:"center",gap:7,minWidth:100,maxWidth:220,flexGrow:1},
});
