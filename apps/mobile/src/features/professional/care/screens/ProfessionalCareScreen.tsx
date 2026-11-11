import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useRouter } from 'expo-router';
import { api } from '@/lib/api';
import { Empty, ErrorText, Loading, Screen, Subtitle, Title } from '@/shared/ui';
import { colors, radius, spacing } from '@/theme/tokens';
import type { CareOverview, CarePatientOverview, PatientListOverview } from '@/features/professional/model/care-overview';

type Filter = 'ALL'|'GOALS'|'ACTIVITIES'|'RECENT';
const empty: CarePatientOverview={patientId:'',activeGoals:0,proposedGoals:0,completedGoals:0,observations7Days:0,activeAssignments:0,inProgressSessions:0,completedSessions7Days:0};
const filters:{id:Filter;label:string}[]=[
  {id:'ALL',label:'Todos'},{id:'GOALS',label:'Com metas'},
  {id:'ACTIVITIES',label:'Com atividades'},{id:'RECENT',label:'Movimentação recente'},
];

export default function ProfessionalCareScreen() {
  const router=useRouter();
  const [overview,setOverview]=useState<CareOverview|null>(null);
  const [patients,setPatients]=useState<PatientListOverview['patients']>([]);
  const [filter,setFilter]=useState<Filter>('ALL');
  const [query,setQuery]=useState('');
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const load=useCallback(async()=>{
    setLoading(true);setError('');
    try {
      const [care,first]=await Promise.all([
        api<CareOverview>('/psychologist/care-overview'),
        api<PatientListOverview>('/psychologist/patients/overview?limit=100&offset=0&sort=RECENT'),
      ]);
      const all=[...first.patients];
      // Paginação no servidor: não truncar o acompanhamento aos primeiros 100 vínculos.
      while(all.length<first.total && all.length<1000){
        const page=await api<PatientListOverview>(`/psychologist/patients/overview?limit=100&offset=${all.length}&sort=RECENT`);
        if(!page.patients.length)break;
        all.push(...page.patients);
      }
      setOverview(care);setPatients(all);if(!care.goalsAvailable)setFilter(old=>old==='GOALS'?'ALL':old);
    }catch(e){setError(e instanceof Error?e.message:'Não foi possível carregar o acompanhamento.');}
    finally{setLoading(false);}
  },[]);
  useFocusEffect(useCallback(()=>{void load();},[load]));
  const summary=useMemo(()=>new Map(overview?.patients.map(row=>[row.patientId,row])??[]),[overview]);
  const visible=useMemo(()=>patients.filter(p=>{
    const data=summary.get(p.id)??empty;
    const hasGoal=overview?.goalsAvailable && (data.activeGoals+data.proposedGoals+data.completedGoals)>0;
    const hasActivity=data.activeAssignments+data.inProgressSessions+data.completedSessions7Days>0;
    const hasRecent=p.recordsThisWeek>0||data.observations7Days>0||data.completedSessions7Days>0;
    return p.displayName.toLocaleLowerCase('pt-BR').includes(query.trim().toLocaleLowerCase('pt-BR')) &&
      (filter==='ALL'||(filter==='GOALS'&&hasGoal)||(filter==='ACTIVITIES'&&hasActivity)||(filter==='RECENT'&&hasRecent));
  }),[patients,summary,query,filter,overview?.goalsAvailable]);
  const go=(id:string,section?:'goals'|'activities')=>router.push({pathname:'/patients/[id]/care',params:{id,...(section?{section}:{})}});
  return <Screen>
    <View style={styles.intro}><Text style={styles.eyebrow}>CENTRAL PROFISSIONAL</Text><Title>Acompanhar</Title>
      <Subtitle>Metas, indicações e atividades dos seus pacientes em uma visão organizada.</Subtitle></View>
    {loading?<Loading/>:null}
    {error?<View style={styles.error}><ErrorText message={error}/><Pressable accessibilityRole="button" onPress={()=>void load()}><Text style={styles.retry}>Tentar novamente</Text></Pressable></View>:null}
    {!loading && !error && overview? <>
      <View style={styles.metrics}>
        <View style={styles.metric}><Ionicons name="flag-outline" size={19} color={colors.primary}/><Text style={styles.metricValue}>{overview.goalsAvailable?overview.totals.activeGoals:'—'}</Text><Text style={styles.metricLabel}>Metas ativas</Text></View>
        <View style={styles.metric}><Ionicons name="book-outline" size={19} color={colors.primary}/><Text style={styles.metricValue}>{overview.totals.activeAssignments}</Text><Text style={styles.metricLabel}>Indicações ativas</Text></View>
        <View style={styles.metric}><Ionicons name="checkmark-circle-outline" size={19} color={colors.primary}/><Text style={styles.metricValue}>{overview.totals.completedSessions7Days}</Text><Text style={styles.metricLabel}>Atividades · 7 dias</Text></View>
      </View>
      {!overview.goalsAvailable?<View style={styles.info}><Ionicons name="information-circle-outline" color={colors.textMuted} size={18}/><Text style={styles.infoText}>As metas são exibidas quando o plano e o vínculo permitem acesso. Nenhuma informação restrita é presumida como zero.</Text></View>:null}
      <View style={styles.titleRow}><Text style={styles.sectionTitle}>Por paciente</Text><Text style={styles.count}>{patients.length} vínculos apresentados</Text></View>
      <View style={styles.search}><Ionicons name="search-outline" size={19} color={colors.textMuted}/><TextInput accessibilityLabel="Buscar paciente" placeholder="Buscar paciente" placeholderTextColor={colors.textSubtle} value={query} onChangeText={setQuery} style={styles.searchInput} autoCorrect={false}/></View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters} accessibilityLabel="Filtrar acompanhamentos">
        {filters.filter(f=>f.id!=='GOALS'||overview.goalsAvailable).map(item=><Pressable key={item.id} accessibilityRole="button" accessibilityState={{selected:filter===item.id}} onPress={()=>setFilter(item.id)} style={[styles.pill,filter===item.id&&styles.pillOn]}><Text style={[styles.pillText,filter===item.id&&styles.pillTextOn]}>{item.label}</Text></Pressable>)}
      </ScrollView>
      {visible.length===0?<Empty title={patients.length?'Nenhum acompanhamento encontrado':'Nenhum paciente vinculado'} description={patients.length?'Altere o filtro ou a busca.':'Vínculos ativos aparecerão nesta central.'}/>:<View style={styles.list}>
        {visible.map(patient=>{const row=summary.get(patient.id)??empty;return <Pressable key={patient.id} accessibilityRole="button" accessibilityLabel={`Abrir acompanhamento de ${patient.displayName}`} onPress={()=>go(patient.id)} style={({pressed})=>[styles.patientCard,pressed&&styles.pressed]}>
          <View style={styles.patientHead}><View style={styles.avatar}><Text style={styles.avatarText}>{patient.displayName.slice(0,1).toLocaleUpperCase('pt-BR')}</Text></View><View style={styles.patientInfo}><Text style={styles.patientName}>{patient.displayName}</Text><Text style={styles.patientMeta}>{patient.recordsThisWeek} {patient.recordsThisWeek===1?'registro emocional':'registros emocionais'} nos últimos 7 dias</Text></View><Ionicons name="chevron-forward" size={19} color={colors.textMuted}/></View>
          <View style={styles.indicators}>
            {overview.goalsAvailable?<Text style={styles.indicator}>{row.activeGoals} {row.activeGoals===1?'meta ativa':'metas ativas'}</Text>:null}
            <Text style={styles.indicator}>{row.activeAssignments} {row.activeAssignments===1?'indicação ativa':'indicações ativas'}</Text>
            {row.completedSessions7Days>0?<Text style={styles.indicator}>{row.completedSessions7Days} {row.completedSessions7Days===1?'atividade concluída':'atividades concluídas'} · 7 dias</Text>:null}
          </View>
        </Pressable>;})}
      </View>}
      <Text style={styles.disclaimer}>Indicadores descritivos; não estabelecem diagnóstico, urgência ou classificação clínica automática. Respeitam o vínculo, as permissões e o período compartilhado.</Text>
    </>:null}
  </Screen>;
}

const styles=StyleSheet.create({
  intro:{gap:spacing.xs},eyebrow:{color:colors.primary,fontSize:10,fontWeight:'800',letterSpacing:1.6},
  metrics:{flexDirection:'row',gap:spacing.sm},metric:{flex:1,minWidth:0,backgroundColor:colors.surface,borderWidth:1,borderColor:colors.border,borderRadius:radius.md,padding:spacing.sm,gap:7},metricValue:{fontSize:23,color:colors.text,fontWeight:'800'},metricLabel:{fontSize:10,lineHeight:14,color:colors.textMuted},
  info:{flexDirection:'row',gap:spacing.sm,alignItems:'flex-start',backgroundColor:colors.surfaceWarm,borderRadius:radius.md,padding:spacing.md},infoText:{flex:1,color:colors.textMuted,fontSize:12,lineHeight:18},
  titleRow:{flexDirection:'row',justifyContent:'space-between',alignItems:'baseline',gap:spacing.sm},sectionTitle:{fontSize:18,fontWeight:'700',color:colors.text},count:{fontSize:11,color:colors.textMuted},
  search:{flexDirection:'row',alignItems:'center',gap:spacing.sm,backgroundColor:colors.surface,borderColor:colors.border,borderWidth:1,borderRadius:radius.md,paddingHorizontal:spacing.md,minHeight:48},searchInput:{flex:1,fontSize:14,color:colors.text,minHeight:46},
  filters:{gap:7,paddingVertical:2},pill:{paddingHorizontal:spacing.md,minHeight:40,borderRadius:radius.pill,backgroundColor:colors.surface,borderWidth:1,borderColor:colors.border,justifyContent:'center'},pillOn:{backgroundColor:colors.primary,borderColor:colors.primary},pillText:{fontSize:12,fontWeight:'600',color:colors.textMuted},pillTextOn:{color:'#FFFFFF'},
  list:{gap:spacing.sm},patientCard:{backgroundColor:colors.surface,borderWidth:1,borderColor:colors.border,padding:spacing.md,borderRadius:radius.lg,gap:spacing.sm},patientHead:{flexDirection:'row',alignItems:'center',gap:spacing.sm},avatar:{backgroundColor:colors.primaryFaint,width:43,height:43,borderRadius:22,alignItems:'center',justifyContent:'center'},avatarText:{color:colors.primary,fontWeight:'800',fontSize:17},patientInfo:{flex:1,gap:4},patientName:{fontWeight:'700',color:colors.text,fontSize:15},patientMeta:{fontSize:11,color:colors.textMuted},indicators:{flexDirection:'row',gap:8,flexWrap:'wrap'},indicator:{color:colors.primary,fontSize:11,backgroundColor:colors.primaryFaint,overflow:'hidden',borderRadius:radius.pill,paddingHorizontal:9,paddingVertical:6,fontWeight:'600'},
  disclaimer:{fontSize:11,color:colors.textSubtle,lineHeight:17},error:{gap:spacing.sm},retry:{color:colors.primary,fontWeight:'700'},pressed:{opacity:0.72},
});
