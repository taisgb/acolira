import { StyleSheet, Text, View } from "react-native";
import type { CareGoal } from "@/lib/types";
import { frequencyTarget, goalWeeks } from "@/features/goals/model/goal-weekly-trends";
import { timesPerWeek } from "@/features/goals/model/frequency-text";
import { colors } from "@/theme/tokens";

type Palette = { strong: string; faint: string; border: string };
/** Descreve registros de execução. Nunca pontua saúde mental ou a ausência de respostas. */
export function GoalEvolution({ goal, palette }: { goal: CareGoal; palette: Palette }) {
  const target = frequencyTarget(goal);
  if (target == null || target < 1 || goal.status === "PROPOSED") return null;
  const weeks = goalWeeks(goal);
  return <View style={[styles.container, { borderColor: palette.border }]} accessibilityLabel={`Evolução semanal de ${goal.title}`}>
    <Text style={styles.heading}>Evolução nas últimas 4 semanas</Text>
    <Text style={styles.description}>{timesPerWeek(target)} · check-ins registrados</Text>
    <View style={styles.grid}>{weeks.map((week,index)=>{
      const percentage = Math.min(100,100*week.done/target);
      return <View style={styles.week} key={week.from}>
        <Text style={styles.label} numberOfLines={1}>{index===3?"Semana atual":week.label}</Text>
        <View style={styles.track}><View style={[styles.fill,{backgroundColor:palette.strong,width:`${percentage}%` as `${number}%`}]}/></View>
        <Text style={styles.value}>{week.records ? `${week.done} de ${target} vezes` : "Sem registros"}</Text>
        {week.records>0&&<Text style={styles.minor}>{week.records} registro{week.records===1?"":"s"}{week.partial?` · ${week.partial} parcial${week.partial===1?"":"is"}`:""}</Text>}
      </View>;
    })}</View>
    <Text style={styles.note}>Dias sem registro são neutros. Estes números não são uma avaliação clínica.</Text>
  </View>;
}
const styles = StyleSheet.create({
  container:{gap:9,backgroundColor:colors.surface,borderWidth:1,borderRadius:16,padding:13},
  heading:{fontSize:14,fontWeight:"700",color:"#24382f"},description:{fontSize:12,lineHeight:18,color:"#63776e"},
  grid:{flexDirection:"row",flexWrap:"wrap",gap:9},week:{flexBasis:"46%",flexGrow:1,minWidth:125,padding:10,borderRadius:11,backgroundColor:"#F7FAF8",gap:7},
  label:{fontSize:11,color:"#5c7468"},track:{height:6,backgroundColor:"#DFE9E2",borderRadius:99,overflow:"hidden"},fill:{height:"100%",borderRadius:99},
  value:{fontSize:12,fontWeight:"700",color:"#21372c"},minor:{fontSize:10,color:"#60776a"},note:{fontSize:11,lineHeight:17,color:"#6B7E73"},
});
