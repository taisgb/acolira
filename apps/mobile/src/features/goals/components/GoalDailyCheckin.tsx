import { useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { api } from "@/lib/api";
import type { CareGoal } from "@/lib/types";
import type { SpacePalette } from "@/features/professional-space/model/professional-space";
import { GoalVisualIcon } from "@/features/goals/model/goal-visuals";
import { weeklyProgress } from "@/features/goals/model/frequency-text";
import { colors } from "@/theme/tokens";

export const isCheckinGoal = (goal: CareGoal) =>
  ["FREQUENCY", "ACTION", "BEHAVIORAL"].includes(goal.trackingType ?? "") ||
  ((goal.trackingType ?? "QUANTITATIVE") === "QUANTITATIVE" && /^dias?(?:\s*(?:por\s+semana|\/semana))?$/i.test(goal.unit.trim()) && goal.target != null && goal.target >= 1 && goal.target <= 7);
// Apenas três escolhas no check-in; NO_OPPORTUNITY permanece no histórico.
const options = [
  { outcome: "DONE", title: "Consegui", icon: "checkmark" },
  { outcome: "PARTIAL", title: "Parcialmente", icon: "remove" },
  { outcome: "NOT_DONE", title: "Não consegui", icon: "close" },
] as const;
type Answer = "DONE" | "PARTIAL" | "NOT_DONE" | "NO_OPPORTUNITY";
const names: Record<Answer,string>={DONE:"Consegui",PARTIAL:"Parcialmente",NOT_DONE:"Não consegui",NO_OPPORTUNITY:"Sem oportunidade"};
const localISO = (date: Date) => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;
function weekDates() {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  start.setDate(start.getDate() - (start.getDay()+6)%7);
  return Array.from({length:7},(_,i)=>{const d=new Date(start);d.setDate(d.getDate()+i);return localISO(d);});
}
const weekdayNames = ["segunda-feira","terça-feira","quarta-feira","quinta-feira","sexta-feira","sábado","domingo"];
/** Rótulo acessível do dia: "segunda-feira, 09/11 (hoje): Consegui". */
export const dayAccessibilityLabel = (day: string, index: number, isToday: boolean, outcome?: Answer) =>
  `${weekdayNames[index]}, ${day.slice(8,10)}/${day.slice(5,7)}${isToday?" (hoje)":""}: ${outcome?names[outcome]:"sem registro"}`;
function WeekView({days,byDate,palette}:{days:string[];byDate:Map<string,{outcome:Answer}>;palette:SpacePalette}) {
 const today=localISO(new Date());
 return <View style={styles.week}>{days.map((day,i)=>{
   const record=byDate.get(day),done=record?.outcome==="DONE";
   const mark = record?.outcome === "DONE" ? "checkmark" as const
     : record?.outcome === "PARTIAL" ? "contrast-outline" as const
     : record?.outcome === "NOT_DONE" ? "close" as const
     : "time-outline" as const;
   return <View key={day} style={styles.weekDay}>
     <Text style={styles.dayLabel}>{["Seg","Ter","Qua","Qui","Sex","Sáb","Dom"][i]}</Text>
     <View accessible accessibilityLabel={dayAccessibilityLabel(day,i,day===today,record?.outcome)} style={[styles.dot,{backgroundColor:done?palette.strong:record?palette.soft:"#F4F6F4",borderColor:day===today?palette.strong:palette.border,borderWidth:day===today?2:1}]}>
       {record?<Ionicons name={mark} size={17} color={done?colors.textOnAction:palette.strong}/>:<Text style={{color:day===today?palette.strong:"#88958F",fontSize:11,fontWeight:"700"}}>{day===today?"Hoje":"·"}</Text>}
     </View>
   </View>;
 })}</View>;
}
export function GoalDailyCheckin({goal,palette,onSaved,disabled=false}:{goal:CareGoal;palette:SpacePalette;onSaved():Promise<void>|void;disabled?:boolean}) {
 const [outcome,setOutcome]=useState<Answer|null>(null),[note,setNote]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const requestPending=useRef(false);
 const today=localISO(new Date()),days=weekDates();
 const checked=goal.observations.filter(o=>"kind" in o && o.kind==="CHECKIN");
 const byDate=new Map(checked.map(o=>[o.date,o]));
 const todayEntry=byDate.get(today),reachedOnce=goal.trackingType==="ACTION" && checked.some(o=>o.outcome==="DONE");
 const weeklyDone=days.filter(day=>byDate.get(day)?.outcome==="DONE").length;
 const target=goal.trackingType==="FREQUENCY"?goal.frequencyTarget:null;
 const showWeek=target!==null || /^dias?(?:\s*(?:por\s+semana|\/semana))?$/i.test(goal.unit.trim());
 async function submit(){
   if(!outcome||busy||disabled||todayEntry||reachedOnce||requestPending.current)return;
   requestPending.current=true;
   setBusy(true);setError("");
   try{
     const timeZone=Intl.DateTimeFormat().resolvedOptions().timeZone||"UTC";
     await api(`/care-goals/${goal.id}/check-ins`,{method:"POST",body:JSON.stringify({date:today,timeZone,outcome,note:note.trim()||null})});
     setOutcome(null);setNote("");await onSaved();
   }catch{setError("Não foi possível registrar. Verifique a conexão e se o dia já foi registrado.");}
   finally{requestPending.current=false;setBusy(false);}
 }
 return <View style={[styles.panel,{borderColor:palette.border}]}>
   <View style={styles.head}><GoalVisualIcon visual={goal.visual} badgeSize={40} size={20}/><View style={{flex:1,gap:3}}><Text style={[styles.eyebrow,{color:palette.strong}]}>SEU ACOMPANHAMENTO</Text><Text style={styles.title}>Check-in de hoje</Text><Text style={styles.hint}>Um registro breve sobre sua experiência.</Text></View><View style={[styles.today,{backgroundColor:palette.faint,borderColor:palette.border}]}><Ionicons name="calendar-outline" color={palette.strong} size={18}/></View></View>
   {showWeek&&<><View style={styles.progressHead}><Text style={styles.progressTitle}>{target!==null?weeklyProgress(weeklyDone,target??0):`${weeklyDone} dia(s) com realização registrada`}</Text><Text style={styles.hint}>Seg – Dom</Text></View><WeekView days={days} byDate={byDate} palette={palette}/></>}
   {todayEntry||reachedOnce?<View style={[styles.done,{backgroundColor:palette.faint,borderColor:palette.border}]}><Ionicons name="checkmark-circle" size={23} color={palette.strong}/><Text style={styles.doneText}>{todayEntry?"Check-in registrado hoje.":"Esta ação já foi registrada como concluída."}</Text></View>:<>
      <Text style={styles.question}>{goal.trackingType==="ACTION"?"Como está essa ação?":goal.trackingType==="BEHAVIORAL"?"Como foi tentar praticar hoje?":"Você conseguiu realizar esta meta hoje?"}</Text>
      <View style={styles.answers} accessibilityLabel="Como foi sua meta hoje?">{options.map(option=>{
        const selected=outcome===option.outcome;
        return <Pressable key={option.outcome} accessibilityRole="radio" accessibilityLabel={option.title} accessibilityState={{selected,disabled:busy||disabled}} onPress={()=>{setOutcome(option.outcome);setError("");}} disabled={busy||disabled} style={[styles.answer,{borderColor:selected?palette.strong:palette.border,backgroundColor:selected?palette.faint:colors.surface,borderWidth:1}]}>
          <View style={[styles.answerIcon,{backgroundColor:selected?palette.strong:"#F1F5F2"}]}><Ionicons name={option.icon} color={selected?colors.textOnAction:"#536A5E"} size={15}/></View>
          <Text style={styles.answerText}>{option.title}</Text>
        </Pressable>;
      })}</View>
      {outcome&&<View style={{gap:7}}><Text style={styles.inputLabel}>Quer contar como foi? (opcional)</Text><TextInput accessibilityLabel="Reflexão opcional" placeholder="Escreva se desejar…" placeholderTextColor="#75847B" multiline maxLength={500} textAlignVertical="top" value={note} onChangeText={setNote} style={[styles.input,{borderColor:palette.border}]}/></View>}
      <Pressable accessibilityRole="button" accessibilityState={{disabled:!outcome||busy||disabled}} disabled={!outcome||busy||disabled} onPress={()=>void submit()} style={[styles.button,{backgroundColor:palette.strong,opacity:(!outcome||busy||disabled) ? 0.5 : 1}]}>{busy?<ActivityIndicator color={colors.textOnAction}/>:<><Text style={styles.buttonText}>Salvar check-in</Text><Ionicons name="arrow-forward" size={18} color={colors.textOnAction}/></>}</Pressable>
   </>}
   {error?<Text accessibilityRole="alert" style={styles.error}>{error}</Text>:null}
   <Text style={styles.footerNote}>Sem registro não significa que a meta não foi cumprida.</Text>
 </View>;
}
const styles=StyleSheet.create({
 panel:{borderWidth:1,borderRadius:20,padding:18,gap:16,backgroundColor:colors.surface},
 head:{flexDirection:"row",alignItems:"flex-start",gap:12},eyebrow:{fontSize:10,fontWeight:"800",letterSpacing:1.2},
 title:{fontSize:20,fontWeight:"800",letterSpacing:-0.45,color:"#23382F",lineHeight:26},hint:{fontSize:12,lineHeight:19,color:"#63776B"},
 today:{width:45,height:45,borderWidth:1,borderRadius:14,alignItems:"center",justifyContent:"center"},
 progressHead:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:12,flexWrap:"wrap"},progressTitle:{color:"#23382F",fontSize:14,fontWeight:"800",lineHeight:20},
 week:{flexDirection:"row",justifyContent:"space-between",gap:3,paddingTop:4},weekDay:{flex:1,minWidth:0,alignItems:"center",gap:8},dayLabel:{fontSize:11,color:"#617368",fontWeight:"700"},
 dot:{width:33,height:33,maxWidth:"100%",borderRadius:17,alignItems:"center",justifyContent:"center"},question:{color:"#23382F",fontSize:15,fontWeight:"800",lineHeight:23},
 answers:{flexDirection:"row",flexWrap:"wrap",alignItems:"center",gap:7},
 answer:{flexDirection:"row",alignItems:"center",gap:7,borderRadius:11,paddingHorizontal:11,paddingVertical:8,minHeight:44,maxWidth:"100%",flexShrink:1},
 answerIcon:{width:22,height:22,borderRadius:11,alignItems:"center",justifyContent:"center"},
 answerText:{fontSize:12,fontWeight:"700",lineHeight:18,color:"#23382F",flexShrink:1},
 inputLabel:{fontWeight:"600",color:"#26382F",fontSize:13},input:{minHeight:82,borderWidth:1,borderRadius:12,padding:14,fontSize:14,lineHeight:21,color:"#23382F",backgroundColor:colors.surface},
 button:{minHeight:48,borderRadius:12,flexDirection:"row",gap:10,alignItems:"center",justifyContent:"center"},buttonText:{fontSize:15,fontWeight:"800",color:colors.textOnAction},
 done:{borderWidth:1,borderRadius:15,flexDirection:"row",alignItems:"center",gap:11,padding:16},doneText:{fontSize:13,fontWeight:"700",lineHeight:20,flex:1,color:"#23382F"},
 footerNote:{fontSize:11,lineHeight:18,color:"#65766C"},error:{fontSize:12,color:"#973C38",lineHeight:18},
});
/** Somente leitura para a psicóloga; datas vazias não significam falha. */
export function GoalWeeklyOverview({goal,palette}:{goal:CareGoal;palette:SpacePalette}) {
 const days=weekDates(),entries=goal.observations.filter(o=>"kind" in o&&o.kind==="CHECKIN");
 const byDate=new Map(entries.map(o=>[o.date,o]));
 const completed=days.filter(day=>byDate.get(day)?.outcome==="DONE").length;
 return <View style={[styles.panel,{padding:14,gap:12,backgroundColor:palette.faint,borderColor:palette.border}]}>
   <View style={{gap:3}}><Text style={[styles.eyebrow,{color:palette.strong}]}>REGISTROS DA SEMANA</Text><Text style={styles.progressTitle}>{goal.trackingType==="FREQUENCY"?`${completed} de ${goal.frequencyTarget} dias com realização registrada`:`${completed} dia(s) com realização registrada`}</Text></View>
   <WeekView days={days} byDate={byDate} palette={palette}/>
   <Text style={styles.footerNote}>✓ Consegui · – Outro resultado · · Sem registro</Text>
 </View>;
}
