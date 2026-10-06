import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";
import { api, apiBinary } from "@/lib/api";
import type { SessionItem } from "@/lib/types";
import { VoiceNoteRecorder } from "@/components/voice-note-recorder";
import { RemoteAudio } from "@/components/remote-audio";
import { Button, Card, Empty, ErrorText, Field, Loading, Screen, Subtitle, TextButton, Title, uiStyles } from "@/components/ui";
import { colors, radius, spacing } from "@/theme/tokens";
import { uuidV7 } from "@/lib/id";

export default function SessionItemsScreen() {
  const textCreateRef=useRef<{content:string;authoredAt:string;clientGeneratedId:string;operationId:string}|null>(null); const [items,setItems]=useState<SessionItem[]>([]); const [content,setContent]=useState(""); const [loading,setLoading]=useState(true); const [saving,setSaving]=useState(false); const [editingId,setEditingId]=useState(""); const [editingText,setEditingText]=useState(""); const [busyId,setBusyId]=useState(""); const [error,setError]=useState("");
  const load=useCallback(async()=>{setLoading(true);setError("");try{setItems(await api<SessionItem[]>("/session-items?limit=100"));}catch(e){setError(e instanceof Error?e.message:"Não foi possível carregar.");}finally{setLoading(false);}},[]); useEffect(()=>{void load();},[load]);
  async function add(){if(!content.trim())return;setSaving(true);setError("");try{const value=content.trim();if(!textCreateRef.current||textCreateRef.current.content!==value)textCreateRef.current={content:value,authoredAt:new Date().toISOString(),clientGeneratedId:uuidV7(),operationId:uuidV7()};await api("/session-items",{method:"POST",body:JSON.stringify(textCreateRef.current)});textCreateRef.current=null;setContent("");await load();}catch(e){setError(e instanceof Error?e.message:"Não foi possível salvar.");}finally{setSaving(false);}}
  async function uploadAudio(wav:ArrayBuffer){setError("");const authoredAt=new Date().toISOString(),clientGeneratedId=uuidV7(),operationId=uuidV7();await apiBinary(`/session-items/audio?authoredAt=${encodeURIComponent(authoredAt)}&clientGeneratedId=${clientGeneratedId}&operationId=${operationId}`,wav,"audio/wav");await load();}
  async function update(item:SessionItem){if(!editingText.trim())return;setBusyId(item.id);setError("");try{await api(`/session-items/${item.id}`,{method:"PATCH",body:JSON.stringify({content:editingText.trim(),expectedVersion:item.version,operationId:uuidV7()})});setEditingId("");setEditingText("");await load();}catch(e){setError(e instanceof Error?e.message:"Não foi possível atualizar.");}finally{setBusyId("");}}
  function confirmRemove(item:SessionItem){Alert.alert("Excluir item","Este item será removido e deixará de ficar disponível pelo vínculo atual.",[{text:"Cancelar",style:"cancel"},{text:"Excluir",style:"destructive",onPress:()=>void remove(item)}]);}
  async function remove(item:SessionItem){setBusyId(item.id);setError("");try{await api<void>(`/session-items/${item.id}?expectedVersion=${item.version}&operationId=${uuidV7()}`,{method:"DELETE"});await load();}catch(e){setError(e instanceof Error?e.message:"Não foi possível excluir.");}finally{setBusyId("");}}
  if(loading)return <Loading/>;
  return <Screen>
    <Title>Para falar na próxima sessão</Title><Subtitle>Registre assuntos que você quer retomar. O conteúdo é compartilhado com quem acompanha você enquanto o vínculo estiver ativo.</Subtitle>
    <View style={styles.shareNotice}><Text style={styles.shareMark}>↗</Text><Text style={styles.shareText}>Compartilhado durante o vínculo ativo</Text></View>
    <View style={styles.composer}><Field label="Novo item" value={content} onChangeText={(value)=>{setContent(value);if(textCreateRef.current?.content!==value.trim())textCreateRef.current=null;}} multiline maxLength={10000} placeholder="O que você quer lembrar de conversar?" style={{minHeight:96,textAlignVertical:"top"}}/>{error?<ErrorText message={error}/>:null}<Button onPress={()=>void add()} disabled={saving||!content.trim()}>{saving?"Salvando…":"Salvar item"}</Button></View>
    <VoiceNoteRecorder onReady={async(wav)=>uploadAudio(wav)}/>
    {items.length===0?<Empty title="Nenhum item salvo" description="Quando você registrar algo, ele ficará organizado aqui para a próxima sessão."/>:<View style={styles.list}>{items.map((item)=><Card key={item.id}>
      <View style={styles.itemHeader}><Text style={uiStyles.cardTitle}>{item.type==="TEXT"?"Anotação":`Áudio · ${Math.ceil(item.durationSeconds??0)}s`}</Text><Text style={styles.date}>{new Date(item.authoredAt).toLocaleDateString("pt-BR",{day:"2-digit",month:"short"})}</Text></View>
      {item.type==="TEXT"&&editingId===item.id?<><Field label="Editar item" value={editingText} onChangeText={setEditingText} multiline maxLength={10000} style={{minHeight:90,textAlignVertical:"top"}}/><View style={styles.actions}><Button compact disabled={busyId===item.id||!editingText.trim()} onPress={()=>void update(item)}>{busyId===item.id?"Salvando…":"Salvar"}</Button><TextButton onPress={()=>{setEditingId("");setEditingText("");}}>Cancelar</TextButton></View></>:item.content?<Text style={styles.content}>{item.content}</Text>:null}
      {item.type==="AUDIO"?<RemoteAudio getUrl={async()=>(await api<{url:string}>(`/session-items/${item.id}/audio-url`,{method:"POST"})).url}/>:null}
      {editingId!==item.id?<View style={styles.actions}>{item.type==="TEXT"?<TextButton onPress={()=>{setEditingId(item.id);setEditingText(item.content??"");}}>Editar</TextButton>:null}<TextButton danger disabled={busyId===item.id} onPress={()=>confirmRemove(item)}>Excluir</TextButton></View>:null}
    </Card>)}</View>}
  </Screen>;
}

const styles=StyleSheet.create({shareNotice:{flexDirection:"row",alignItems:"center",gap:spacing.xs,alignSelf:"flex-start",paddingHorizontal:10,paddingVertical:7,borderRadius:radius.pill,backgroundColor:colors.primaryFaint},shareMark:{color:colors.primary,fontSize:14,fontWeight:"800"},shareText:{color:colors.primary,fontSize:12,fontWeight:"700"},composer:{gap:spacing.md,padding:spacing.md,borderRadius:radius.lg,backgroundColor:colors.surface,borderWidth:1,borderColor:colors.border},list:{gap:spacing.sm},itemHeader:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:spacing.sm},date:{color:colors.textSubtle,fontSize:11},content:{color:colors.text,fontSize:14,lineHeight:21},actions:{flexDirection:"row",alignItems:"center",gap:spacing.md,flexWrap:"wrap"}});
