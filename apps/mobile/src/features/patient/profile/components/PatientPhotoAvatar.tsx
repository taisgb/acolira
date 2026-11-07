import { useEffect, useState } from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import { privatePatientPhotoDataUri } from "@/lib/api";
import { colors } from "@/theme/tokens";

/** Private patient avatar. Loads with authenticated fetch; never uses a public image URL. */
export function PatientPhotoAvatar({
  displayName, path, available, size=58, revision=0, tint=colors.primary, identityKey="",
}: {
  displayName:string;
  path:string;
  available:boolean;
  size?:number;
  revision?:number;
  identityKey?:string;
  tint?:string;
}){
  const [uri,setUri]=useState<string|null>(null);
  useEffect(()=>{
    let active=true;
    setUri(null);
    if(available)void privatePatientPhotoDataUri(path)
      .then(value=>{if(active)setUri(value);})
      .catch(()=>{if(active)setUri(null);});
    return ()=>{active=false;};
  },[path,available,revision,identityKey]);
  const initials=displayName.trim().split(/\s+/).slice(0,2)
    .map(part=>Array.from(part)[0]??"").join("").toLocaleUpperCase("pt-BR")||"P";
  return <View style={[styles.avatar,{width:size,height:size,borderRadius:size/2}]} importantForAccessibility="no">
    <Text style={[styles.initials,{color:tint,fontSize:size*.34}]}>{initials}</Text>
    {uri?<Image source={{uri}} resizeMode="cover"
      style={[StyleSheet.absoluteFill,{borderRadius:size/2}]}
      onError={()=>setUri(null)}/>:null}
  </View>;
}
const styles=StyleSheet.create({
 avatar:{backgroundColor:colors.primaryFaint,overflow:"hidden",alignItems:"center",justifyContent:"center"},
 initials:{fontWeight:"800"},
});
