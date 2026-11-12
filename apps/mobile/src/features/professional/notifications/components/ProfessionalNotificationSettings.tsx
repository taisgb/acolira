import {useCallback,useEffect,useState} from "react";
import {Pressable,StyleSheet,Switch,Text,View} from "react-native";
import {api} from "@/lib/api";
import {colors,spacing} from "@/theme/tokens";
import {useProfessionalVisualTheme} from "@/features/professional-space/model/use-professional-visual-theme";
type Kind="LINK_ACCEPTED"|"ACTIVITY_COMPLETED"|"GOAL_CHECKIN";
type Preference={kind:Kind;enabled:boolean};
type Notice={id:string;kind:Kind;message:string;createdAt:string;readAt:string|null};
type Cursor={before:string;beforeId:string};
const labels:Record<Kind,string>={LINK_ACCEPTED:"Convites aceitos e vínculos concluídos",ACTIVITY_COMPLETED:"Atividades indicadas concluídas",GOAL_CHECKIN:"Check-ins de metas"};
export function ProfessionalNotificationSettings(){
 const theme=useProfessionalVisualTheme();
 const [preferences,setPreferences]=useState<Preference[]>([]);
 const [available,setAvailable]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [opened,setOpened]=useState(false);
 const [items,setItems]=useState<Notice[]>([]);
 const [next,setNext]=useState<Cursor|null>(null);
 const load=useCallback(async()=>{
  const result=await api<{available:boolean;preferences:Preference[]}>("/me/notification-preferences");
  setAvailable(result.available);setPreferences(result.preferences);
 },[]);
 useEffect(()=>{let active=true;void api<{available:boolean;preferences:Preference[]}>("/me/notification-preferences").then(result=>{if(active){setAvailable(result.available);setPreferences(result.preferences);}}).catch(()=>undefined);return()=>{active=false;};},[]);
 async function change(kind:Kind,enabled:boolean){
  if(busy)return;setBusy(true);setError("");
  try{await api<void>("/me/notification-preferences",{method:"PUT",body:JSON.stringify({kind,enabled})});await load();setOpened(false);setItems([]);}
  catch{setError("Não foi possível atualizar esta preferência. Tente novamente.");}
  finally{setBusy(false);}
 }
 async function show(cursor?:Cursor){
  if(busy)return;setBusy(true);setError("");
  try{
   const query=cursor?"?before="+encodeURIComponent(cursor.before)+"&beforeId="+encodeURIComponent(cursor.beforeId):"";
   const page=await api<{items:Notice[];next:Cursor|null}>("/me/notifications"+query);
   setItems(old=>cursor?[...old,...page.items.filter(item=>!old.some(o=>o.id===item.id))]:page.items);setNext(page.next);setOpened(true);
  }catch{setError("Não foi possível consultar os avisos. Tente novamente.");}
  finally{setBusy(false);}
 }
 async function read(id:string){
  if(busy)return;setBusy(true);setError("");
  try{await api<void>("/me/notifications/"+id+"/read",{method:"PATCH"});setItems(old=>old.map(n=>n.id===id?{...n,readAt:new Date().toISOString()}:n));}
  catch{setError("Não foi possível marcar o aviso como lido.");}
  finally{setBusy(false);}
 }
 if(!available)return null;
 return <View style={styles.section}>
  <Text style={styles.heading}>Avisos por categoria</Text>
  <Text style={styles.hint}>Escolha quais avisos deseja receber. Eventos repetitivos são agrupados por vínculo e categoria, em janelas de uma hora.</Text>
  {preferences.map(p=><View key={p.kind} style={styles.row}>
   <Text style={styles.label}>{labels[p.kind]}</Text>
   <Switch accessibilityLabel={labels[p.kind]} accessibilityState={{checked:p.enabled,disabled:busy}} value={p.enabled} disabled={busy} onValueChange={value=>void change(p.kind,value)} trackColor={{false:colors.border,true:theme.ready?theme.soft:colors.primarySoft}} thumbColor={p.enabled?(theme.ready?theme.strong:colors.primary):colors.surface}/>
  </View>)}
  <Pressable accessibilityRole="button" accessibilityState={{expanded:opened,disabled:busy}} disabled={busy} style={styles.action} onPress={()=>opened?setOpened(false):void show()}>
   <Text style={[styles.actionText,theme.ready&&{color:theme.strong}]}>{opened?"Ocultar avisos":"Ver avisos recentes"}</Text>
  </Pressable>
  {opened&&items.length===0?<Text style={styles.hint}>Nenhum aviso disponível.</Text>:null}
  {opened?items.map(item=><Pressable key={item.id} accessibilityRole="button" accessibilityLabel={item.message+(item.readAt?". Lido":". Marcar como lido")} disabled={busy||Boolean(item.readAt)} onPress={()=>void read(item.id)} style={styles.notice}>
   <Text style={[styles.label,!item.readAt&&styles.unread]}>{item.message}</Text>
   <Text style={styles.hint}>{new Date(item.createdAt).toLocaleString("pt-BR")}{item.readAt?" · Lido":""}</Text>
  </Pressable>):null}
  {opened&&next?<Pressable accessibilityRole="button" disabled={busy} style={styles.action} onPress={()=>void show(next)}><Text style={[styles.actionText,theme.ready&&{color:theme.strong}]}>Carregar mais avisos</Text></Pressable>:null}
  {error?<Text accessibilityRole="alert" style={styles.error}>{error}</Text>:null}
 </View>;
}
const styles=StyleSheet.create({
 section:{padding:spacing.md,gap:spacing.sm},
 heading:{fontSize:15,fontWeight:"600",color:colors.text},
 hint:{fontSize:12,lineHeight:18,color:colors.textMuted},
 row:{flexDirection:"row",alignItems:"center",gap:spacing.sm,minHeight:48},
 label:{flex:1,fontSize:14,lineHeight:20,color:colors.text},
 action:{minHeight:44,justifyContent:"center"},
 actionText:{fontSize:14,color:colors.primary,fontWeight:"600"},
 notice:{paddingVertical:spacing.sm,gap:spacing.xs,borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:colors.border},
 unread:{fontWeight:"600"},
 error:{fontSize:12,lineHeight:18,color:colors.danger}
});
