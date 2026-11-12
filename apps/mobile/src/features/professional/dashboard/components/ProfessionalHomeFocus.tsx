import Ionicons from '@expo/vector-icons/Ionicons';
import { PatientPhotoAvatar } from '@/features/patient/profile/components/PatientPhotoAvatar';
import type { ProfessionalHomeFocus as HomeFocusData, HomeFocusPatient } from '../model/home-focus';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Skeleton } from '@/shared/ui';

const INK = '#213530';
const MUTED = '#60716B';
const LINE = '#EAE9E2';

export type ProfessionalHomeFocusProps = {
  data: HomeFocusData | null;
  loading: boolean;
  color: string;
  activePatientCount?: number | undefined;
  patientName?: string | undefined;
  patientId?: string | undefined;
  photoIds: ReadonlySet<string>;
  identityKey: string;
  onOpenPatient: (patientId: string) => void;
  onPatients: () => void;
  onGoals: () => void;
  onFocus: (kind: 'inactive' | 'frequency' | 'all') => void;
};

function lastRecordDescription(patient: HomeFocusPatient): string {
  if (!patient.lastRecordAt) return 'Sem registros acessíveis nos últimos 7 dias';
  const time = Date.parse(patient.lastRecordAt);
  if (!Number.isFinite(time)) return 'Sem registros nos últimos 7 dias';
  const days = Math.floor(Math.max(0, Date.now() - time) / 86400000);
  return `Último registro há ${days} ${days === 1 ? 'dia' : 'dias'}`;
}

function PatientLine({ patient, photoIds, identityKey, color, onPress, divider = false }: {
  patient: HomeFocusPatient;
  photoIds: ReadonlySet<string>;
  identityKey: string;
  color: string;
  onPress: () => void;
  divider?: boolean;
}) {
  const detail = lastRecordDescription(patient);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${patient.displayName}. ${detail}. Abrir acompanhamento.`}
      onPress={onPress}
      style={({pressed}) => [styles.patientRow, divider && styles.line, pressed && styles.pressed]}
    >
      <PatientPhotoAvatar
        displayName={patient.displayName}
        path={`/psychologist/patients/${patient.patientId}/photo`}
        available={photoIds.has(patient.patientId)}
        size={42}
        identityKey={identityKey}
        tint={color}
      />
      <View style={styles.patientCopy}>
        <Text numberOfLines={1} style={styles.patientName}>{patient.displayName}</Text>
        <Text numberOfLines={2} style={styles.patientDetail}>{detail}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={MUTED} />
    </Pressable>
  );
}

function ParticipationRow({comparison, color, onPress}: {
  comparison: NonNullable<HomeFocusData['comparison']>;
  color: string;
  onPress: () => void;
}) {
  const delta = comparison.currentRate - comparison.previousRate;
  const difference = Math.abs(delta);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Participação nos registros. Atual ${comparison.currentRate} por cento, anterior ${comparison.previousRate} por cento, diferença de ${difference} pontos percentuais ${delta > 0 ? 'a mais' : delta < 0 ? 'a menos' : ''}. ${comparison.eligiblePatients} pacientes com dados comparáveis. Abrir indicadores.`}
      onPress={onPress}
      style={({pressed}) => [styles.participation, pressed && styles.pressed]}
    >
      <View style={styles.participationCopy}>
        <Text style={styles.sectionLabel}>Participação nos registros</Text>
        <View style={styles.percentRow}>
          <Text style={styles.currentValue}>{comparison.currentRate}%</Text>
          <Text style={styles.previousValue}>antes {comparison.previousRate}%</Text>
        </View>
        <Text style={styles.participationDetail}>
          14 dias · {comparison.eligiblePatients} {comparison.eligiblePatients === 1 ? 'paciente comparável' : 'pacientes comparáveis'}
        </Text>
      </View>
      <View style={styles.deltaBlock}>
        <View style={styles.deltaRow}>
          <Ionicons
            name={
              delta > 0
                ? 'trending-up-outline'
                : delta < 0
                  ? 'trending-down-outline'
                  : 'remove-outline'
            }
            size={16}
            color={color}
          />
          <Text style={[styles.deltaValue, { color }]}>{difference} p.p.</Text>
        </View>
        <Ionicons name="chevron-forward" size={17} color={MUTED} />
      </View>
    </Pressable>
  );
}

function SmallAction({title, detail, color, icon, onPress, photo}: {
  title: string; detail: string; color: string;
  icon: 'calendar-outline' | 'people-outline' | 'layers-outline';
  onPress: () => void;
  photo?: {name: string; id: string; available: boolean; identityKey: string};
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${detail}`}
      onPress={onPress}
      style={({pressed}) => [styles.patientRow, pressed && styles.pressed]}
    >
      {photo ? <PatientPhotoAvatar
        key={`${photo.identityKey}:${photo.id}`}
        displayName={photo.name}
        path={`/psychologist/patients/${photo.id}/photo`}
        available={photo.available}
        identityKey={photo.identityKey}
        size={42}
        tint={color}
      /> : <View style={[styles.smallIcon, {backgroundColor:`${color}10` }]}>
        <Ionicons name={icon} size={21} color={color} />
      </View>}
      <View style={styles.patientCopy}>
        <Text style={styles.patientName} numberOfLines={2}>{title}</Text>
        <Text style={styles.patientDetail} numberOfLines={2}>{detail}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={MUTED} />
    </Pressable>
  );
}

export function ProfessionalHomeFocus({
  data, loading, color, activePatientCount, patientName, patientId, photoIds, identityKey,
  onOpenPatient, onPatients, onGoals, onFocus,
}: ProfessionalHomeFocusProps) {
  const insights = data?.mode === 'INSIGHTS' || data?.mode === 'ADVANCED';
  const inactive = data?.inactive.patients.slice(0,2) ?? [];
  const inactiveCount = data?.inactive.count ?? 0;
  const coverage = data?.coverage;
  const showFrequency = insights && !data?.comparison && (data?.frequency.count ?? 0) > 0;
  const allRecent = !!coverage && coverage.totalPatients > 0
    && coverage.eligiblePatients === coverage.totalPatients
    && coverage.recentPatients === coverage.eligiblePatients;

  return <View style={styles.container}>
    <View style={styles.heading}>
      <View style={styles.headingCopy}>
        <Text style={styles.title}>Para acompanhar</Text>
        <Text style={styles.subtitle}>{insights ? 'Observações para revisar nesta semana' : 'Continue seus acompanhamentos'}</Text>
      </View>

    </View>

    {loading ? <View style={styles.card}><Skeleton height={56}/><Skeleton height={55}/></View> : null}
    {!loading && !data ? <View style={styles.card}>
      <Text style={styles.errorTitle}>Acompanhamento indisponível</Text>
      <Text style={styles.errorDetail}>Atualize a Home para consultar esta seção.</Text>
    </View> : null}

    {!loading && data ? <View style={styles.card}>
      {insights && !coverage ? <SmallAction
        title="Atualize a API"
        detail="A versão em execução ainda não fornece o resumo de acompanhamento"
        color={color} icon="people-outline" onPress={onPatients}
      /> : insights ? <>
        {inactive.length > 0 ? <>
          {inactive.map((patient,index)=><PatientLine
            key={`${identityKey}:${patient.patientId}`}
            patient={patient}
            photoIds={photoIds}
            identityKey={identityKey}
            color={color}
            onPress={()=>onOpenPatient(patient.patientId)}
            divider={index>0}
          />)}
          {inactiveCount>2 ? <Pressable
            accessibilityRole="button" onPress={()=>onFocus('inactive')}
            accessibilityLabel={`Ver outros ${inactiveCount-2} pacientes sem registros recentes`}
            style={({pressed})=>[styles.moreTextWrap,pressed&&styles.pressed]}
          >
            <Text style={[styles.moreText,{color}]}>
              + {inactiveCount-2} {inactiveCount-2===1?'outro paciente':'outros pacientes'}
            </Text>
          </Pressable> : null}
        </> : <SmallAction
          title={coverage!.totalPatients===0 ? 'Explore seus pacientes'
            : allRecent ? 'Todos com registros recentes'
            : coverage!.eligiblePatients===0 ? 'Histórico em construção'
            : 'Sem ausência de registros identificada'}
          detail={coverage!.totalPatients===0 ? 'Comece pelo acompanhamento individual'
            : allRecent ? `${coverage!.recentPatients} de ${coverage!.totalPatients} pacientes registraram nos últimos 7 dias`
            : coverage!.eligiblePatients===0 ? 'Ainda não há 7 dias completos para comparar'
            : 'Consulte os registros disponíveis dos pacientes'}
          color={color} icon={coverage!.totalPatients===0?'people-outline':'calendar-outline'}
          onPress={coverage!.totalPatients===0?onPatients:()=>onFocus('all')}
        />}

        {data.comparison ? <View style={styles.line}>
          <ParticipationRow comparison={data.comparison} color={color} onPress={()=>onFocus('all')} />
        </View> : null}
        {showFrequency ? <View style={styles.line}>
          <SmallAction
            title="Mudança na frequência"
            detail={`${data.frequency.count} ${data.frequency.count===1?'paciente com redução de registros':'pacientes com redução de registros'}`}
            color={color} icon="layers-outline"
            onPress={()=>onFocus('frequency')}
          />
        </View> : null}
      </> : <>
        {patientId ? <SmallAction
          title={patientName || 'Retomar paciente'}
          detail="Retomar acompanhamento individual"
          icon="people-outline"
          photo={{id:patientId,name:patientName || 'Paciente',available:photoIds.has(patientId),identityKey}}
          color={color}
          onPress={()=>onOpenPatient(patientId)}
        /> : <SmallAction
          title={activePatientCount === 0 ? 'Convide seu primeiro paciente' : 'Seus pacientes'}
          detail={activePatientCount === 0 ? 'Comece um novo acompanhamento' : 'Consulte os acompanhamentos individuais'}
          color={color} icon="people-outline" onPress={onPatients}
        />}
        {data.goalsAvailable ? <View style={styles.line}>
          <SmallAction title="Consultar metas" detail="Metas e check-ins dos pacientes"
            color={color} icon="layers-outline" onPress={onGoals}/>
        </View> : null}
      </>}
    </View> : null}
  </View>;
}

const styles=StyleSheet.create({
  container:{gap:11},
  heading:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:6},
  headingCopy:{flex:1,minWidth:0,gap:2},
  title:{fontSize:19,lineHeight:25,fontWeight:'800',letterSpacing:-.35,color:INK},
  subtitle:{fontSize:12,color:MUTED,lineHeight:17},
  seeAll:{borderRadius:22,minHeight:40,paddingHorizontal:11,flexDirection:'row',alignItems:'center',gap:4},
  seeAllText:{fontSize:12,fontWeight:'800'},
  card:{borderRadius:22,backgroundColor:'#FFFCF9',borderColor:LINE,borderWidth:1,
    paddingHorizontal:15,paddingVertical:2,shadowColor:'#26372E',shadowOpacity:.045,shadowRadius:9,elevation:2},
  patientRow:{minHeight:65,paddingVertical:12,flexDirection:'row',alignItems:'center',gap:12},
  patientCopy:{flex:1,minWidth:0,gap:3},
  patientName:{color:INK,fontSize:14,fontWeight:'700',lineHeight:19},
  patientDetail:{color:MUTED,fontSize:12,lineHeight:17},
  line:{borderTopColor:LINE,borderTopWidth:1},
  pressed:{opacity:.7},
  moreTextWrap:{paddingVertical:6,paddingLeft:54,alignSelf:'flex-start'},
  moreText:{fontWeight:'700',fontSize:12},
  participation:{flexDirection:'row',alignItems:'center',gap:10,paddingVertical:15,minHeight:97},
  participationCopy:{flex:1,minWidth:0,gap:5},
  sectionLabel:{fontSize:13,color:INK,fontWeight:'700',lineHeight:18},
  percentRow:{flexDirection:'row',alignItems:'baseline',gap:10,flexWrap:'wrap'},
  currentValue:{fontSize:25,lineHeight:30,fontWeight:'800',color:INK,fontVariant:['tabular-nums']},
  previousValue:{fontSize:12,color:MUTED},
  participationDetail:{fontSize:11,lineHeight:16,color:MUTED},
  deltaBlock:{alignItems:'flex-end',justifyContent:'space-between',gap:10},
  deltaRow:{flexDirection:'row',alignItems:'center',gap:2},
  deltaValue:{fontWeight:'700',fontSize:12,fontVariant:['tabular-nums']},
  smallIcon:{width:42,height:42,borderRadius:21,alignItems:'center',justifyContent:'center'},
  errorTitle:{paddingTop:13,fontSize:13,fontWeight:'800',color:INK},
  errorDetail:{paddingTop:4,paddingBottom:13,fontSize:12,color:MUTED,lineHeight:17},
});
