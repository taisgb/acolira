import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { Analytics } from "@/lib/types";
import { Card, uiStyles } from "@/shared/ui";
import { colors, spacing } from "@/theme/tokens";
import { contextLabels } from "@/features/emotions/components/ContextCategories";
import { CareGoals } from "@/features/goals/components/CareGoals";

const tabs=["Visão geral","Evolução","Padrões","Contextos e relações","Preparar sessão"] as const;
const n=(v:number|null|undefined)=>v==null?"—":v.toLocaleString("pt-BR",{maximumFractionDigits:2});

export function AnalyticsDetails({data,patientId}:{data:Analytics;patientId:string}){
 const [tab,setTab]=useState<typeof tabs[number]>("Visão geral"),[series,setSeries]=useState("");
 const days=series?data.timeline?.find(f=>f.emotionId===series)?.days??[]:data.daily;
 return <View style={styles.stack}>
  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
  <View style={styles.nav}>
    {tabs.filter(t=>t==="Visão geral"||t==="Evolução"||t==="Contextos e relações"||Boolean(data.patterns)).map(t=>
      <Pressable key={t} accessibilityRole="button" accessibilityState={{selected:tab===t}} onPress={()=>setTab(t)} style={[styles.chip,tab===t&&styles.selected]}>
        <Text style={styles.text}>
           {t}</Text></Pressable>)}
  </View>
  </ScrollView>

 {tab==="Visão geral"?<>
  <Card>
    <Text style={uiStyles.cardTitle}>
      Qualidade dos dados
      </Text>
      <Text style={uiStyles.muted}>
        {data.quality.recordCount} registros · {data.quality.daysWithRecords} de {data.quality.completeAccessibleDays} dias completos com registro ({n(data.quality.coveragePercentage)}%).
      </Text>
      <Text style={uiStyles.muted}>
        {data.quality.partialDays} dias parciais ou em andamento. {data.quality.daysWithoutRecords.length} dias completos sem registro.
      </Text>
      <Text style={uiStyles.muted}>
        Padrões exigem {data.quality.minimumRecords} registros em {data.quality.minimumDays} dias completos. Regra do produto, sem validade clínica atribuída.
      </Text>
  </Card>
  {data.insights?.length?<Card>
    <Text style={uiStyles.cardTitle}>
      Observações do período
    </Text>
  {data.insights.map(i=>
    <View key={i.id}>
      <Text style={styles.text}>
        {i.text}
      </Text>
      <Text style={uiStyles.muted}>
        {i.sampleSize} registros · {i.days} dias · {i.rule}
      </Text>
    </View>)}
    </Card>:null}</>:null}

 {tab==="Evolução"?<Card>
  <Text style={uiStyles.cardTitle}>
    Intensidade ao longo do tempo
  </Text><ScrollView horizontal><View style={styles.nav}><Pressable style={styles.chip} onPress={()=>setSeries("")} accessibilityRole="button" accessibilityState={{selected:!series}}><Text style={styles.text}>Todas</Text></Pressable>{data.timeline?.map(f=><Pressable style={styles.chip} key={f.emotionId} onPress={()=>setSeries(f.emotionId)} accessibilityRole="button" accessibilityState={{selected:series===f.emotionId}}><Text style={styles.text}>{f.name??"Emoção"}</Text></Pressable>)}</View></ScrollView><ScrollView horizontal><View style={styles.timeline}>{days.map(d=><View key={d.date} style={styles.column} accessible accessibilityLabel={`${d.date}, ${d.recordCount} registros, intensidade ${n(d.meanIntensity)}, cobertura ${d.coverage}`}><Text style={styles.small}>{n(d.meanIntensity)}</Text><View style={styles.barSpace}>{d.meanIntensity==null?<Text style={styles.small}>—</Text>:<View style={[styles.bar,{height:d.meanIntensity*22}]}/>}</View><Text style={styles.small}>{d.date.slice(8)} / {d.date.slice(5,7)}</Text><Text style={styles.small}>{d.recordCount} reg.</Text></View>)}</View></ScrollView><Text style={uiStyles.muted}>Escala de 1 a 5. UTC. Dias sem registro não têm intensidade zero.</Text>{data.comparison?.status==="COMPARABLE"?data.comparison.emotionShareChanges.map(c=><Text style={styles.text} key={c.emotionId}>{data.summary.frequencies.find(f=>f.emotionId===c.emotionId)?.name??data.previous?.summary.frequencies.find(f=>f.emotionId===c.emotionId)?.name??"Emoção"}: {c.percentagePointDelta>0?"+":""}{n(c.percentagePointDelta)} pontos percentuais em relação ao período anterior.</Text>):null}</Card>:null}
 {tab==="Padrões"&&data.patterns?<Card><Text style={uiStyles.cardTitle}>Dia e horário dos registros (UTC)</Text>{data.patterns.status!=="AVAILABLE"?<Text style={uiStyles.muted}>Amostra insuficiente para destacar padrões.</Text>:<><ScrollView horizontal><View>{[1,2,3,4,5,6,0].map(w=><View key={w} style={styles.heatRow}><Text style={[styles.small,{width:34}]}>{["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"][w]}</Text>{data.patterns!.heatmap.filter(c=>c.weekday===w).map(c=><View key={c.hour} style={[styles.cell,c.recordCount>0&&styles.selected]} accessible accessibilityLabel={`${["Domingo","Segunda","Terça","Quarta","Quinta","Sexta","Sábado"][w]}, ${c.hour}h UTC: ${c.recordCount} registros, média ${n(c.meanIntensity)}, ${c.accessibleOccurrences} dias completos disponíveis`}><Text style={styles.small}>{c.hour}h</Text><Text style={styles.text}>{c.recordCount||"—"}</Text></View>)}</View>)}</View></ScrollView>{data.patterns.recurrences.map(r=><Text style={styles.text} key={r.emotionId}>{r.name??"Emoção"}: {r.recordCount} registros em {r.daysWithRecords} dias.</Text>)}<Text style={uiStyles.muted}>Descreve horários de registro; não explica suas causas.</Text></>}</Card>:null}
 {tab==="Contextos e relações" ? <Card>
   <Text style={uiStyles.cardTitle}>Contextos compartilhados</Text>
   {!data.contextCounts?.length ? (
     <Text style={uiStyles.muted}>Nenhuma categoria compartilhada neste período.</Text>
   ) : (
     <>
       <Text style={uiStyles.muted}>Categorias informadas nos registros acessíveis. Um registro pode conter até quatro áreas.</Text>
       {data.contextCounts.map(c => <View style={styles.stack} key={c.tag}>
         <Text style={styles.text}>
          {contextLabels[c.tag] ?? c.tag}: {c.recordCount} {c.recordCount === 1 ? "registro" : "registros"}
          </Text>
       </View>)}
     </>
   )}
   {data.contexts?.length ? <>
     <Text style={uiStyles.cardTitle}>Relações entre contextos e emoções</Text>
     <Text style={uiStyles.muted}>
      {data.contextCoverage?.recordsWithSharedTags} de {data.contextCoverage?.totalRecords} registros com categorias.
      </Text>
     {data.contexts.map(c => <View style={styles.stack} key={c.tag}>
       <Text style={uiStyles.cardTitle}>{contextLabels[c.tag] ?? c.tag}</Text>
       <Text style={styles.text}>{c.recordCount} registros em {c.daysWithRecords} dias · intensidade média {n(c.meanIntensity)}/5</Text>
       {c.status === "AVAILABLE" ? c.frequencies.map(f => <Text key={f.emotionId} style={uiStyles.muted}>
         {f.name ?? "Emoção"}: {f.count} · {n(f.percentage)}% · intensidade {n(f.meanIntensity)}
       </Text>) : <Text style={uiStyles.muted}>Amostra insuficiente para detalhar relações.</Text>}
     </View>)}
   </> : <Text style={uiStyles.muted}>Relações entre emoção e contexto dependem do plano Avançado e de dados suficientes.</Text>}
   <Text style={uiStyles.muted}>Associações descritivas, sem inferência causal. Textos dos comentários e assuntos da próxima sessão não são analisados.</Text>
 </Card> : null}

 {tab==="Preparar sessão"?<>{data.preparation?<>
  <Card>
    <Text style={uiStyles.cardTitle}>
      Preparar a próxima conversa
    </Text>
    <Text style={uiStyles.muted}>{data.preparation.sampleSize}
      registros acessíveis.
    </Text>
    {data.preparation.insights.map((s,i)=><Text key={`i${i}`} style={styles.text}>{s}</Text>)}
    <Text style={uiStyles.cardTitle}>Perguntas para explorar</Text>
    {data.preparation.questions.map((s,i)=>
      <Text key={`q${i}`} style={styles.text}>
        {s}
      </Text>)}
    {data.preparation.activities?.map(a=>
    <Text key={a.status} style={uiStyles.muted}>
      Atividades {a.status==="COMPLETED"?"concluídas":a.status==="IN_PROGRESS"?"em andamento":"encerradas sem conclusão"}: {a.count}
    </Text>
     )
    }
    {data.preparation.limitations.map((s,i)=>
      <Text key={`l${i}`} style={uiStyles.muted}>
        {s}
      </Text>
    )}
  </Card>
  <CareGoals patientId={patientId}/>
</>:<Card>
  <Text style={uiStyles.muted}>Preparação da sessão e metas disponíveis no plano Avançado.</Text>
</Card>}</>:null}
 </View>;
}


const styles=StyleSheet.create(
  {
    stack:{gap:spacing.md},
    nav:{flexDirection:"row",
    gap:8,
    paddingVertical:6},
    chip:{
      padding:12,
      borderRadius:12,
      borderWidth:1,
      borderColor:colors.border
    },
    selected:{
      backgroundColor:colors.primaryFaint,
      borderColor:colors.primary},
      text:{
        color:colors.text,
        fontSize:13,
        lineHeight:19
      },
      small:{
        color:colors.textMuted,
        fontSize:10
      },
        timeline:{
          flexDirection:"row",
          gap:8,
          paddingVertical:12
        },
        column:{
          width:48,
          alignItems:"center",
          gap:4
        },
        barSpace:{
          height:110,
          justifyContent:"flex-end",
          alignItems:"center"
        },
        bar:{
          width:18,
          backgroundColor:colors.primary,
          borderRadius:5
        },
        heatRow:{
          flexDirection:"row",
          gap:4,
          marginBottom:4,
          alignItems:"center"
        },
        cell:{
          width:40,
          height:48,
          alignItems:"center",
          justifyContent:"center",
          borderWidth:1,
          borderColor:colors.border,
          borderRadius:5
        }
      });
