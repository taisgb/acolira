import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors, spacing } from "@/theme/tokens";



export const contextLabels:Record<string,string>=
  {
    WORK:"Trabalho",
    RELATIONSHIPS:"Relacionamentos",
    FAMILY:"Família",
    HEALTH:"Saúde",
    SLEEP:"Sono",
    STUDY:"Estudos",
    LEISURE:"Lazer",
    OTHER:"Outro"
  };

  export function ContextCategories({tags,onTags}:{
    tags:string[];onTags:(v:string[])=>void}){
 return <View style={styles.stack}>
  <Text style={styles.title}>Selecione de 1 a 4 categorias</Text>
  <View style={styles.wrap}>
    {Object.entries(contextLabels).map(([code,label])=>
      <Pressable key={code} accessibilityRole="checkbox" accessibilityState={{
        checked:tags.includes(code),disabled:!tags.includes(code)&&tags.length>=4
      }}
      disabled={!tags.includes(code)&&tags.length>=4}
      onPress={()=>onTags(tags.includes(code)?tags.filter(t=>t!==code):[...tags,code])}
      style={[styles.choice,tags.includes(code)&&styles.selected]}>
        <Text style={styles.text}>
          {tags.includes(code)?"✓ ":""}{label}
        </Text></Pressable>)}
  </View>
  <Text style={styles.hint}>
    O texto informado e as categorias deste registro serão compartilhados com o(a) profissional que você está vinculado(a).
  </Text>
  </View>;
}
const styles=StyleSheet.create({
  stack:{
    gap:spacing.sm
  },
  wrap:{
    flexDirection:"row",
    flexWrap:"wrap",
    gap:spacing.sm
  },
  title:{
    fontSize:14,
    fontWeight:"600",
    color:colors.text
  },
  text:{
    fontSize:13,
    color:colors.text
  },
  hint:{
    fontSize:11,
    color:colors.textMuted
  },
  row:{
    flexDirection:"row",
    gap:spacing.sm,
    alignItems:"center"
  },
  choice:{
    padding:12,
    borderWidth:1,
    borderColor:colors.border,
    borderRadius:12
  },
  selected:{
    backgroundColor:colors.primaryFaint,
    borderColor:colors.primary
  }
});
