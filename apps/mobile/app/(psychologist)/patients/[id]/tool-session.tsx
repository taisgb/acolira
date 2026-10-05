import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { api } from "@/lib/api";
import { displayValue } from "@/lib/tool-engine";
import { dateTime, sessionStatus } from "@/lib/psychologist";
import type { Emotion, ToolSession } from "@/lib/types";
import { Button, Card, ErrorText, Loading, Screen, Subtitle, Title, uiStyles } from "@/components/ui";
import { colors, radius, spacing } from "@/theme/tokens";

export default function ProfessionalToolSession() {
  const { sessionId } = useLocalSearchParams<{ id: string; sessionId: string }>(); const router = useRouter();
  const [session, setSession] = useState<ToolSession|null>(null); const [emotions,setEmotions]=useState<Emotion[]>([]); const [feedback,setFeedback]=useState<"USEFUL"|"PARTIALLY_USEFUL"|"NOT_USEFUL"|"">(""); const [comment,setComment]=useState(""); const [loading,setLoading]=useState(true); const [busy,setBusy]=useState(false); const [error,setError]=useState(""); const [message,setMessage]=useState("");
  const load=useCallback(async()=>{if(!sessionId)return;setLoading(true);setError("");try{const [row,emotionRows]=await Promise.all([api<ToolSession>(`/tool-sessions/${sessionId}`),api<Emotion[]>("/emotions")]);setSession(row);setEmotions(emotionRows);}catch(e){setError(e instanceof Error?e.message:"Não foi possível carregar a atividade.");}finally{setLoading(false);}},[sessionId]);
  useEffect(()=>{void load();},[load]);
  const emotionById=useMemo(()=>new Map(emotions.map((emotion)=>[emotion.id,emotion.name])),[emotions]);
  async function sendFeedback(){if(!session||!feedback)return;setBusy(true);setError("");setMessage("");try{await api(`/tool-sessions/${session.id}/feedback`,{method:"PUT",body:JSON.stringify({rating:feedback,comment:comment.trim()||null})});setMessage("Feedback profissional registrado.");}catch(e){setError(e instanceof Error?e.message:"Não foi possível enviar o feedback.");}finally{setBusy(false);}}
  if(loading)return <Loading/>;
  if(!session)return <Screen><Pressable onPress={()=>router.back()}><Text style={styles.back}>← Voltar</Text></Pressable>{error?<ErrorText message={error}/>:null}</Screen>;
  return <Screen>
    <Pressable onPress={()=>router.back()}><Text style={styles.back}>← Voltar</Text></Pressable><Text style={styles.eyebrow}>{session.definition.code}</Text><Title>{session.definition.name}</Title><Subtitle>{sessionStatus(session.status)} · iniciada em {dateTime(session.startedAt)}</Subtitle>
    {error?<ErrorText message={error}/>:null}{message?<Text style={styles.success}>{message}</Text>:null}
    {session.customInstruction?<Card><Text style={uiStyles.cardTitle}>Orientação registrada</Text><Text>{session.customInstruction}</Text></Card>:null}
    {session.sourceContext?.status==="AVAILABLE"?<Card><Text style={uiStyles.cardTitle}>Contexto de origem</Text><Text>{emotionById.get(session.sourceContext.emotionId)??"Emoção"} · intensidade {session.sourceContext.intensity}/5</Text>{session.sourceContext.context?<Text>{session.sourceContext.context}</Text>:null}<Text style={uiStyles.muted}>Somente leitura; o registro emocional de origem não é alterado.</Text></Card>:null}
    <Card><Text style={uiStyles.cardTitle}>Respostas autorizadas</Text>{session.answers.length===0?<Text style={uiStyles.muted}>Nenhuma resposta disponível.</Text>:session.answers.map((answer)=><View key={answer.stepId} style={styles.answer}><Text style={styles.answerKey}>{session.definition.steps.find((step)=>step.id===answer.stepId)?.title??answer.key}</Text><Text>{displayValue(answer.value)||"—"}</Text></View>)}</Card>
    {session.artifactContent?<Card><Text style={uiStyles.cardTitle}>Material gerado</Text>{Object.entries(session.artifactContent).map(([key,value])=><View key={key} style={styles.answer}><Text style={styles.answerKey}>{key}</Text><Text>{displayValue(value)}</Text></View>)}</Card>:null}
    {session.status==="COMPLETED"?<Card><Text style={uiStyles.cardTitle}>Avaliação profissional da atividade</Text><Text style={uiStyles.muted}>Registre apenas a utilidade percebida da atividade. Este campo não representa medida de eficácia clínica.</Text><View style={styles.feedback}>{(["USEFUL","PARTIALLY_USEFUL","NOT_USEFUL"] as const).map((rating)=><Pressable key={rating} onPress={()=>setFeedback(rating)} style={[styles.feedbackOption,feedback===rating&&styles.feedbackActive]}><Text style={[styles.feedbackText,feedback===rating&&styles.feedbackTextActive]}>{rating==="USEFUL"?"Útil":rating==="PARTIALLY_USEFUL"?"Parcialmente útil":"Não útil"}</Text></Pressable>)}</View><TextInput multiline value={comment} maxLength={500} onChangeText={setComment} placeholder="Comentário opcional" placeholderTextColor={colors.textMuted} style={styles.comment}/><Button disabled={!feedback||busy} onPress={()=>void sendFeedback()}>{busy?"Enviando…":"Enviar feedback"}</Button></Card>:null}
  </Screen>;
}
const styles=StyleSheet.create({back:{color:colors.primary,fontWeight:"700"},eyebrow:{color:colors.primary,fontSize:11,fontWeight:"800",letterSpacing:1.1},success:{color:colors.positive,fontWeight:"600"},answer:{gap:4,paddingVertical:spacing.sm,borderBottomWidth:1,borderBottomColor:colors.border},answerKey:{fontWeight:"700",color:colors.text},feedback:{gap:spacing.sm},feedbackOption:{minHeight:44,justifyContent:"center",alignItems:"center",borderWidth:1,borderColor:colors.border,borderRadius:radius.sm,backgroundColor:colors.surface},feedbackActive:{borderColor:colors.primary,backgroundColor:colors.primarySoft},feedbackText:{color:colors.text,fontWeight:"600"},feedbackTextActive:{color:colors.primary},comment:{minHeight:100,borderWidth:1,borderColor:colors.border,borderRadius:radius.sm,padding:12,color:colors.text,textAlignVertical:"top",backgroundColor:colors.surface}});
