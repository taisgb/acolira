import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { api } from "@/lib/api";
import { assignmentStatus, dateTime, sessionStatus } from "@/lib/psychologist";
import type { ToolArtifact, ToolAssignment, ToolCatalogItem, ToolSessionSummary } from "@/lib/types";
import { Button, Card, Empty, ErrorText, Loading, Screen, Subtitle, Title, uiStyles } from "@/components/ui";
import { colors, radius, spacing } from "@/theme/tokens";

type Tab = "assignments" | "sessions" | "artifacts";
export default function PatientTools() {
  const { id } = useLocalSearchParams<{ id: string }>(); const router = useRouter();
  const [assignments, setAssignments] = useState<ToolAssignment[]>([]); const [sessions, setSessions] = useState<ToolSessionSummary[]>([]); const [artifacts, setArtifacts] = useState<ToolArtifact[]>([]); const [catalog, setCatalog] = useState<ToolCatalogItem[]>([]); const [tab, setTab] = useState<Tab>("assignments"); const [loading, setLoading] = useState(true); const [busy, setBusy] = useState(""); const [error, setError] = useState("");
  const load = useCallback(async () => {
    if (!id) return; setLoading(true); setError("");
    try { const [a,s,r,c] = await Promise.all([api<ToolAssignment[]>(`/psychologist/patients/${id}/tool-assignments?limit=100&offset=0`), api<ToolSessionSummary[]>(`/psychologist/patients/${id}/tool-sessions?limit=100&offset=0`), api<ToolArtifact[]>(`/psychologist/patients/${id}/tool-artifacts?limit=100&offset=0`), api<ToolCatalogItem[]>("/therapeutic-tools").catch(() => [])]); setAssignments(a); setSessions(s); setArtifacts(r); setCatalog(c); }
    catch (e) { setError(e instanceof Error ? e.message : "Não foi possível carregar as ferramentas."); }
    finally { setLoading(false); }
  }, [id]);
  useEffect(() => { void load(); }, [load]);
  const toolByVersion = useMemo(() => new Map(catalog.map((tool) => [tool.toolVersionId, tool.definition.name])), [catalog]);
  function cancelAssignment(item: ToolAssignment) { Alert.alert("Cancelar indicação?", "A atividade deixa de ficar disponível para novas execuções. Sessões já existentes permanecem no histórico.", [{ text:"Voltar",style:"cancel" },{ text:"Cancelar indicação",style:"destructive",onPress:()=>void cancelNow(item.id)}]); }
  async function cancelNow(assignmentId: string) { setBusy(assignmentId); setError(""); try { await api(`/tool-assignments/${assignmentId}`,{method:"PATCH",body:JSON.stringify({status:"CANCELLED"})}); await load(); } catch(e){setError(e instanceof Error?e.message:"Não foi possível cancelar a indicação.");} finally{setBusy("");} }
  if (loading) return <Loading />;
  return <Screen>
    <Pressable onPress={() => router.back()}><Text style={styles.back}>← Voltar</Text></Pressable><Title>Ferramentas</Title><Subtitle>Acompanhe indicações, execuções e materiais gerados para este paciente.</Subtitle>
    <View style={styles.tabs}>{(["assignments","sessions","artifacts"] as const).map((value)=><Pressable key={value} onPress={()=>setTab(value)} style={[styles.tab,tab===value&&styles.tabActive]}><Text style={[styles.tabText,tab===value&&styles.tabTextActive]}>{value==="assignments"?"Indicações":value==="sessions"?"Atividades":"Cartões"}</Text></Pressable>)}</View>
    {error?<ErrorText message={error}/>:null}
    {tab==="assignments" ? (assignments.length===0?<Empty title="Nenhuma indicação" description="A indicação de novas ferramentas pode ser feita pela Biblioteca Terapêutica na versão web."/>:assignments.map((item)=><Card key={item.id}><View style={styles.row}><Text style={uiStyles.cardTitle}>{toolByVersion.get(item.toolVersionId)??"Ferramenta terapêutica"}</Text><Text style={styles.status}>{assignmentStatus(item.status)}</Text></View>{item.customInstruction?<Text>{item.customInstruction}</Text>:null}<Text style={uiStyles.muted}>Disponível desde {dateTime(item.availableFrom)}{item.availableUntil?` · até ${dateTime(item.availableUntil)}`:""}</Text>{item.status==="ACTIVE"?<Button variant="secondary" disabled={busy===item.id} onPress={()=>cancelAssignment(item)}>{busy===item.id?"Cancelando…":"Cancelar indicação"}</Button>:null}</Card>)) : null}
    {tab==="sessions" ? (sessions.length===0?<Empty title="Nenhuma atividade iniciada" description="Quando o paciente iniciar uma atividade indicada, ela aparecerá aqui."/>:sessions.map((item)=><Pressable key={item.id} onPress={()=>router.push({pathname:"/patients/[id]/tool-session",params:{id,sessionId:item.id}})}><Card><View style={styles.row}><Text style={uiStyles.cardTitle}>{toolByVersion.get(item.toolVersionId)??"Atividade"}</Text><Text style={styles.status}>{sessionStatus(item.status)}</Text></View><Text style={uiStyles.muted}>Iniciada em {dateTime(item.startedAt)}</Text><Text style={styles.link}>Ver atividade →</Text></Card></Pressable>)) : null}
    {tab==="artifacts" ? (artifacts.length===0?<Empty title="Nenhum cartão salvo" description="Materiais gerados pelas ferramentas aparecerão aqui quando disponíveis."/>:artifacts.map((item)=><Card key={item.id}><View style={styles.row}><Text style={uiStyles.cardTitle}>{item.session.definition.name}</Text><Text style={styles.status}>{item.status==="ACTIVE"?"Ativo":"Arquivado"}</Text></View><Text style={uiStyles.muted}>Versão {item.version}</Text>{item.session.artifactContent?<Text>{Object.values(item.session.artifactContent).map((value)=>Array.isArray(value)?value.join(" · "):typeof value==="object"?"":String(value??"")).filter(Boolean).join("\n")}</Text>:null}</Card>)) : null}
    <Card><Text style={uiStyles.muted}>A criação e edição detalhada de indicações permanecem no web. O mobile prioriza acompanhamento e ações rápidas.</Text></Card>
  </Screen>;
}
const styles=StyleSheet.create({back:{color:colors.primary,fontWeight:"700"},tabs:{flexDirection:"row",backgroundColor:colors.surfaceMuted,borderRadius:radius.pill,padding:4,gap:4},tab:{flex:1,paddingVertical:10,alignItems:"center",borderRadius:radius.pill},tabActive:{backgroundColor:colors.surface},tabText:{color:colors.textMuted,fontSize:12,fontWeight:"700"},tabTextActive:{color:colors.primary},row:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",gap:spacing.sm},status:{color:colors.primary,fontSize:12,fontWeight:"700"},link:{color:colors.primary,fontWeight:"700"}});
