import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { CareGoals } from '@/features/goals/components/CareGoals';
import { PatientActivities } from '@/features/professional/tools/components/PatientActivities';
import { Screen, Subtitle, Title } from '@/shared/ui';
import { colors, radius, spacing } from '@/theme/tokens';

type Section='goals'|'activities';
export default function PatientCareScreen(){
  const {id,section}=useLocalSearchParams<{id:string;section?:Section}>();
  const [selected,setSelected]=useState<Section>(section==='activities'?'activities':'goals');
  const router=useRouter();
  return <Screen>
    <Pressable accessibilityRole="button" onPress={()=>router.back()} style={styles.back}><Ionicons name="chevron-back" size={20} color={colors.primary}/><Text style={styles.backText}>Acompanhar</Text></Pressable>
    <Title>Plano de acompanhamento</Title>
    <Subtitle>Consulte e gerencie metas e atividades terapêuticas deste paciente.</Subtitle>
    <View style={styles.tabs}>{(['goals','activities'] as const).map(t=><Pressable key={t} accessibilityRole="button" accessibilityState={{selected:selected===t}} onPress={()=>setSelected(t)} style={[styles.tab,selected===t&&styles.active]}><Ionicons name={t==='goals'?'flag-outline':'book-outline'} size={17} color={selected===t?colors.primary:colors.textMuted}/><Text style={[styles.tabText,selected===t&&styles.activeText]}>{t==='goals'?'Metas':'Atividades'}</Text></Pressable>)}</View>
    {id ? selected==='goals'?<CareGoals patientId={id}/>:<PatientActivities patientId={id}/> : null}
    {selected==='activities'&&id?<Pressable accessibilityRole="button" onPress={()=>router.push({pathname:'/patients/[id]/tools',params:{id}})} style={styles.secondary}><Text style={styles.secondaryText}>Abrir atividades terapêuticas</Text><Ionicons name="chevron-forward" size={15} color={colors.primary}/></Pressable>:null}
  </Screen>;
}
const styles=StyleSheet.create({
  back:{flexDirection:'row',alignItems:'center',alignSelf:'flex-start',gap:4,minHeight:40},backText:{fontSize:13,fontWeight:'700',color:colors.primary},
  tabs:{flexDirection:'row',borderRadius:radius.pill,padding:4,backgroundColor:colors.surfaceMuted,gap:4},
  tab:{flex:1,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:6,borderRadius:radius.pill,minHeight:46},active:{backgroundColor:colors.surface},tabText:{fontSize:13,fontWeight:'700',color:colors.textMuted},activeText:{color:colors.primary},
  secondary:{flexDirection:'row',justifyContent:'center',alignItems:'center',gap:4,padding:spacing.sm},secondaryText:{color:colors.primary,fontSize:11},
});
