import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { api } from '@/lib/api';
import { idempotencyKey } from '@/lib/id';
import { ToolFieldEditor } from '@/features/tools/components/ToolField';
import { fieldLabel, validValue } from '@/features/tools/model/tool-runtime';
import type { Emotion, ToolCatalogItem } from '@/lib/types';
import { Button, ErrorText, Loading, Screen, Subtitle, Title } from '@/shared/ui';
import { colors, radius, spacing } from '@/theme/tokens';
import { useProfessionalVisualTheme } from '@/features/professional-space/model/use-professional-visual-theme';
import { ThemePending } from '@/features/professional/patients/components/PatientSubscreen';


export default function AssignToolScreen() {
  const {id,toolVersionId}=useLocalSearchParams<{id:string;toolVersionId:string}>();
  const router=useRouter();
  const theme=useProfessionalVisualTheme();
  const [catalog,setCatalog]=useState<ToolCatalogItem[]>([]);
  const [emotions,setEmotions]=useState<Emotion[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [configuration,setConfiguration]=useState<Record<string,unknown>|null>(null);
  const [instruction,setInstruction]=useState('');
  const [busy,setBusy]=useState(false);
  const saving=useRef(false);
  const [key]=useState(()=>idempotencyKey());
  const load=useCallback(async()=>{
    setLoading(true);setError('');
    try {
      const [items,emotionsList]=await Promise.all([
        api<ToolCatalogItem[]>('/therapeutic-tools'),
        api<Emotion[]>('/emotions/history'),
      ]);
      const selected=items.find(item=>item.toolVersionId===toolVersionId);
      if(!selected)throw new Error('Esta ferramenta não está disponível para indicação.');
      setCatalog(items);setEmotions(emotionsList);
      setConfiguration({...selected.definition.defaults});
    }catch(e){setError(e instanceof Error?e.message:'Não foi possível carregar a ferramenta.');}
    finally{setLoading(false);}
  },[toolVersionId]);
  // Tela de configuração montada apenas uma vez; não descartar edição ao mudar de app.
  useEffect(()=>{void load();},[load]);
  const tool=useMemo(()=>catalog.find(item=>item.toolVersionId===toolVersionId),[catalog,toolVersionId]);
  function updateConfig(field:string,value:unknown){setConfiguration(old=>{
    const next={...(old??{})};if(value===undefined)delete next[field];else next[field]=value;return next;
  });}
  async function submit(){
    if(!id||!tool||!configuration||saving.current)return;
    const pending=tool.definition.assignmentFields.find(item=>(item.required||configuration[item.key]!==undefined)&&!validValue(item.field,configuration[item.key],configuration));
    if(pending){setError(`Revise o campo “${fieldLabel(pending.key)}” antes de indicar.`);return;}
    if(tool.definition.rules.requiresGuidance&&configuration.priorGuidanceConfirmed!==true){setError('Confirme que a orientação prévia foi realizada.');return;}
    if(tool.definition.rules.requiresContentReview&&configuration.contentReviewConfirmed!==true){setError('Confirme a revisão do conteúdo e das condições de uso.');return;}
    if(tool.definition.rules.firstAssignmentInstruction&&!instruction.trim()){setError('Inclua uma orientação breve. Ela será necessária na primeira indicação.');return;}
    saving.current=true;setBusy(true);setError('');
    try{
      await api(`/psychologist/patients/${id}/tool-assignments`,{
        method:'POST',headers:{'idempotency-key':key},
        body:JSON.stringify({toolVersionId:tool.toolVersionId,customInstruction:instruction.trim()||null,configuration,availableFrom:new Date().toISOString(),allowReuse:false}),
      });
      Alert.alert('Indicação realizada','A atividade foi disponibilizada conforme as permissões do vínculo.',[
        {text:'Ver atividades',onPress:()=>router.back()},
      ]);
    }catch(e){setError(e instanceof Error?e.message:'Não foi possível indicar a atividade.');}
    finally{saving.current=false;setBusy(false);}
  }
  // Sem tema confirmado não há cor a exibir (evita flash institucional em espaços personalizados).
  if(!theme.ready)return <ThemePending/>;
  return <Screen>
    <Pressable accessibilityRole="button" onPress={()=>router.back()} style={styles.back}><Ionicons name="chevron-back" size={20} color={theme.strong}/><Text style={[styles.backText,{color:theme.strong}]}>Atividades</Text></Pressable>
    <Text style={[styles.eyebrow,{color:theme.strong}]}>INDICAÇÃO TERAPÊUTICA</Text>
    <Title>{tool?.definition.name??'Indicar ferramenta'}</Title>
    <Subtitle>Configure a orientação antes de disponibilizar a ferramenta para este paciente.</Subtitle>
    {loading?<Loading color={theme.strong}/>:null}
    {error?<ErrorText message={error}/>:null}
    {!loading&&!tool?<Button accentColor={theme.strong} variant="secondary" onPress={()=>void load()}>Recarregar</Button>:null}
    {tool&&configuration?<>
      <View style={[styles.notice,{backgroundColor:theme.faint}]}><Ionicons name="shield-checkmark-outline" size={19} color={theme.strong}/><Text style={styles.noticeText}>A indicação será vinculada ao paciente selecionado. O acesso continua sujeito às permissões da API e do plano.</Text></View>
      <Text style={styles.description}>{tool.definition.description}</Text>
      {tool.definition.assignmentFields.filter(item=>!['priorGuidanceConfirmed','contentReviewConfirmed'].includes(item.key)).map(item=><View key={item.key} style={styles.field}><Text style={styles.label}>{fieldLabel(item.key)}{item.required?' *':''}</Text><ToolFieldEditor accent={theme} field={item.field} value={configuration[item.key]} context={configuration} emotions={emotions} disabled={busy} onChange={value=>updateConfig(item.key,value)}/></View>)}
      {tool.definition.rules.requiresGuidance?<Pressable accessibilityRole="checkbox" accessibilityState={{checked:configuration.priorGuidanceConfirmed===true}} disabled={busy} onPress={()=>updateConfig('priorGuidanceConfirmed',configuration.priorGuidanceConfirmed!==true)} style={styles.confirm}><Ionicons name={configuration.priorGuidanceConfirmed===true?'checkbox':'square-outline'} size={23} color={theme.strong}/><Text style={styles.confirmText}>Confirmei a orientação prévia ao paciente.</Text></Pressable>:null}
      {tool.definition.rules.requiresContentReview?<Pressable accessibilityRole="checkbox" accessibilityState={{checked:configuration.contentReviewConfirmed===true}} disabled={busy} onPress={()=>updateConfig('contentReviewConfirmed',configuration.contentReviewConfirmed!==true)} style={styles.confirm}><Ionicons name={configuration.contentReviewConfirmed===true?'checkbox':'square-outline'} size={23} color={theme.strong}/><Text style={styles.confirmText}>Revisei o conteúdo e as condições de uso desta adaptação.</Text></Pressable>:null}
      <View style={styles.field}><Text style={styles.label}>Orientação para o paciente{tool.definition.rules.firstAssignmentInstruction?' *':''}</Text>
        <TextInput accessibilityLabel="Orientação para o paciente" value={instruction} onChangeText={setInstruction} maxLength={500} editable={!busy} multiline placeholder="Uma instrução breve para a atividade" placeholderTextColor={colors.textSubtle} style={styles.textarea}/><Text style={styles.counter}>{instruction.length}/500</Text></View>
      <Text style={styles.footnote}>A indicação ficará disponível imediatamente. Configurações adicionais de agendamento continuam disponíveis na versão web.</Text>
      <Button accentColor={theme.strong} disabled={busy} onPress={()=>void submit()}>{busy?'Indicando…':'Confirmar indicação'}</Button>
      <Button accentColor={theme.strong} disabled={busy} variant="secondary" onPress={()=>router.back()}>Cancelar</Button>
    </>:null}
  </Screen>;
}
const styles=StyleSheet.create({
  back:{flexDirection:'row',alignItems:'center',alignSelf:'flex-start',minHeight:42},backText:{fontSize:13,fontWeight:'700'},
  eyebrow:{fontSize:10,fontWeight:'800',letterSpacing:1.4},description:{fontSize:13,lineHeight:20,color:colors.textMuted},
  notice:{flexDirection:'row',gap:spacing.sm,alignItems:'flex-start',padding:spacing.md,borderRadius:radius.md},noticeText:{flex:1,fontSize:12,lineHeight:18,color:colors.text},
  field:{gap:spacing.sm,paddingVertical:spacing.xs},label:{fontSize:13,fontWeight:'700',color:colors.text},
  confirm:{flexDirection:'row',gap:spacing.sm,alignItems:'center',padding:spacing.md,borderWidth:1,borderColor:colors.border,borderRadius:radius.md,backgroundColor:colors.surface,minHeight:52},confirmText:{flex:1,fontSize:13,lineHeight:19,color:colors.text},
  textarea:{backgroundColor:colors.surface,borderColor:colors.border,borderWidth:1,borderRadius:radius.md,padding:spacing.md,minHeight:108,textAlignVertical:'top',color:colors.text,fontSize:14},counter:{color:colors.textSubtle,fontSize:11,textAlign:'right'},footnote:{fontSize:11,color:colors.textSubtle,lineHeight:17},
});
