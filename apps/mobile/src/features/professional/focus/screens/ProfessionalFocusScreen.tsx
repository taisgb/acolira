import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api } from '@/lib/api';
import { useAuth } from '@/providers/auth-provider';
import { useProfessionalVisualTheme } from '@/features/professional-space/model/use-professional-visual-theme';
import type { HomeFocusPatient, ProfessionalHomeFocus } from '@/features/professional/dashboard/model/home-focus';
import { ErrorText, Skeleton, TextButton } from '@/shared/ui';

const INK = '#213530';
const MUTED = '#60716B';
const CREAM = '#F8F6F1';

function PatientsSection({title,description,patients,color,onOpen}: {
  title:string;description:string;patients:HomeFocusPatient[];color:string;
  onOpen:(id:string)=>void;
}) {
  return <View style={styles.section}>
    <Text style={styles.sectionTitle}>{title}</Text>
    <Text style={styles.sectionDesc}>{description}</Text>
    <View style={styles.card}>
      {patients.length===0 ? <View style={styles.placeholder}><Ionicons name="checkmark-circle-outline" size={21} color={color}/><Text style={styles.placeholderText}>Nenhuma pessoa atende a este critério.</Text></View>:
        patients.map((item,index)=><Pressable key={item.patientId} accessibilityRole="button"
          accessibilityLabel={`Abrir acompanhamento de ${item.displayName}`}
          onPress={()=>onOpen(item.patientId)}
          style={({pressed})=>[styles.patient,index>0&&styles.divider,pressed&&{opacity:.72}]}>
          <View style={[styles.initials,{backgroundColor:`${color}17`}]}>
            <Text style={[styles.initialsText,{color}]}>{item.displayName.trim().slice(0,1).toLocaleUpperCase('pt-BR')||'P'}</Text>
          </View>
          <View style={{flex:1,minWidth:0,gap:3}}>
            <Text numberOfLines={1} style={styles.patientName}>{item.displayName}</Text>
            <Text style={styles.patientMeta}>{title==='Frequência reduzida'?`${item.previousDays} → ${item.currentDays} dias registrados em períodos de 14 dias`:'Sem registros nos últimos 7 dias completos'}</Text>
          </View>
          <Ionicons name="chevron-forward" color={MUTED} size={18}/>
        </Pressable>)}
    </View>
  </View>;
}

export default function ProfessionalFocusScreen(){
  const router=useRouter();
  const {user}=useAuth();
  const {category}=useLocalSearchParams<{category:string}>();
  const theme=useProfessionalVisualTheme();
  const [data,setData]=useState<ProfessionalHomeFocus|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  useFocusEffect(useCallback(()=>{
    let active=true;
    setData(null);setLoading(true);setError('');
    void api<ProfessionalHomeFocus>('/psychologist/home-focus')
      .then(result=>{if(active)setData(result);})
      .catch(()=>{if(active)setError('Não foi possível consultar o acompanhamento.');})
      .finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[user?.id]));
  const hasInsights=data?.mode==='INSIGHTS'||data?.mode==='ADVANCED';
  const current=category==='inactive'||category==='frequency'?category:'all';
  const open=(id:string)=>router.push({pathname:'/patients/[id]',params:{id}});
  return <SafeAreaView style={styles.safe} edges={['top']}>
    <ScrollView contentContainerStyle={styles.page}>
      <Pressable accessibilityRole="button" accessibilityLabel="Voltar" onPress={()=>router.back()} style={styles.back}>
        <Ionicons name="arrow-back" size={21} color={theme.strong}/><Text style={[styles.backLabel,{color:theme.strong}]}>Hoje</Text>
      </Pressable>
      <Text style={styles.title}>Para acompanhar</Text>
      <Text style={styles.subtitle}>Mudanças objetivas na frequência de registros. Os indicadores não são avaliações clínicas.</Text>
      {loading?<View style={styles.card}><Skeleton height={64}/><Skeleton height={64}/></View>:null}
      {error?<View style={{gap:6}}><ErrorText message={error}/><TextButton onPress={()=>router.back()}>Voltar</TextButton></View>:null}
      {!loading&&!hasInsights&&data?<View style={styles.card}><View style={styles.placeholder}><Ionicons name="lock-closed-outline" size={20} color={MUTED}/><Text style={styles.placeholderText}>Seu plano permite o acompanhamento individual. Comparações automáticas não estão habilitadas.</Text></View></View>:null}
      {!loading&&hasInsights&&data ? <>
        {data.comparison?<View style={styles.summary}>
          <Text style={styles.summaryTitle}>Participação dos pacientes</Text>
          <Text style={styles.summaryNumbers}>{data.comparison.previousRate}%  →  {data.comparison.currentRate}%</Text>
          <Text style={styles.summaryMeta}>Períodos consecutivos de 14 dias completos, no horário local de cada paciente.{data.comparison.eligiblePatients} pacientes com histórico comparável; porcentagem de dias com registros.</Text>
        </View>:null}
        {current!=='frequency'?<PatientsSection color={theme.strong} title="Sem registros recentes"
          description="Pacientes com pelo menos 7 dias de vínculo e acesso consentido, sem registros nos últimos 7 dias completos."
          patients={data.inactive.patients} onOpen={open}/>:null}
        {current!=='inactive'?<PatientsSection color={theme.strong} title="Frequência reduzida"
          description="Comparação com 28 dias completos de histórico acessível: pelo menos 4 dias no período anterior, queda de 3 dias e redução mínima de 50%."
          patients={data.frequency.patients} onOpen={open}/>:null}
        <Text style={styles.privacy}>Mudanças na frequência não significam piora emocional. Eventos fora do consentimento, registros excluídos e vínculos inativos não são considerados.</Text>
      </>:null}
    </ScrollView>
  </SafeAreaView>;
}

const styles=StyleSheet.create({
  safe:{flex:1,backgroundColor:CREAM},page:{padding:19,paddingBottom:36,gap:15},
  back:{flexDirection:'row',alignItems:'center',gap:7,minHeight:44,alignSelf:'flex-start'},backLabel:{fontSize:14,fontWeight:'700'},
  title:{color:INK,fontSize:26,fontWeight:'800',letterSpacing:-.6},subtitle:{color:MUTED,fontSize:13,lineHeight:19},
  summary:{backgroundColor:'#EDF1ED',borderRadius:20,padding:17,gap:8},summaryTitle:{color:INK,fontWeight:'800',fontSize:15},summaryNumbers:{color:INK,fontWeight:'800',fontSize:26},summaryMeta:{color:MUTED,fontSize:11,lineHeight:17},
  section:{gap:9},sectionTitle:{color:INK,fontSize:18,fontWeight:'800'},sectionDesc:{color:MUTED,fontSize:12,lineHeight:17},
  card:{backgroundColor:'#FFFCF9',borderRadius:20,borderWidth:1,borderColor:'#ECEAE3',paddingHorizontal:14,paddingVertical:5},
  patient:{flexDirection:'row',alignItems:'center',gap:12,minHeight:75,paddingVertical:10},divider:{borderTopWidth:1,borderTopColor:'#ECEAE3'},
  initials:{width:42,height:42,borderRadius:21,justifyContent:'center',alignItems:'center'},initialsText:{fontSize:15,fontWeight:'800'},
  patientName:{color:INK,fontSize:14,fontWeight:'800'},patientMeta:{color:MUTED,fontSize:11,lineHeight:17},
  placeholder:{paddingVertical:18,flexDirection:'row',gap:10,alignItems:'flex-start'},placeholderText:{flex:1,color:MUTED,fontSize:12,lineHeight:17},
  privacy:{color:MUTED,fontSize:11,lineHeight:17},
});
