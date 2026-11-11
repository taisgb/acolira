import { useEffect, useState } from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import { privatePatientPhotoDataUri } from "@/lib/api";
import { colors } from "@/theme/tokens";

// Cache volátil em memória, isolado por conta autenticada (identityKey); nunca persistido.
// Evita trocar foto por iniciais ao remontar listas. Sem identityKey não há cache.
const photoCache=new Map<string,string>();
const PHOTO_CACHE_LIMIT=60;
function cacheKey(identityKey:string,path:string,revision:number){
  return identityKey?`${identityKey}|${path}|${revision}`:null;
}

/** Limpa fotos privadas da memória ao encerrar a sessão. */
export function clearPatientPhotoCache(){photoCache.clear();}

/** Private patient avatar. Loads with authenticated fetch; never uses a public image URL. */
export function PatientPhotoAvatar({
  displayName, path, available, size=58, revision=0, tint=colors.primary, background, identityKey="",
}: {
  displayName:string;
  path:string;
  available:boolean;
  size?:number;
  revision?:number;
  identityKey?:string;
  tint?:string;
  /** Fundo das iniciais; padrão institucional quando ausente. */
  background?:string;
}){
  const key=cacheKey(identityKey,path,revision);
  const [uri,setUri]=useState<string|null>(()=>available&&key?photoCache.get(key)??null:null);
  useEffect(()=>{
    let active=true;
    const cached=available&&key?photoCache.get(key)??null:null;
    setUri(cached);
    if(!available&&key)photoCache.delete(key);
    // Revalida sempre: o cache só evita o flash; a foto atual substitui a anterior.
    if(available)void privatePatientPhotoDataUri(path)
      .then(value=>{
        if(!active)return;
        if(key){
          if(photoCache.size>=PHOTO_CACHE_LIMIT)photoCache.delete(photoCache.keys().next().value as string);
          photoCache.delete(key);
          photoCache.set(key,value);
        }
        setUri(value);
      })
      .catch(()=>{if(active)setUri(null);});
    return ()=>{active=false;};
  },[path,available,revision,identityKey]);
  const initials=displayName.trim().split(/\s+/).slice(0,2)
    .map(part=>Array.from(part)[0]??"").join("").toLocaleUpperCase("pt-BR")||"P";
  return <View style={[styles.avatar,{width:size,height:size,borderRadius:size/2},background?{backgroundColor:background}:null]} importantForAccessibility="no">
    <Text style={[styles.initials,{color:tint,fontSize:size*.34}]}>{initials}</Text>
    {uri?<Image source={{uri}} resizeMode="cover"
      style={[StyleSheet.absoluteFill,{borderRadius:size/2}]}
      fadeDuration={0}
      onError={()=>{if(key)photoCache.delete(key);setUri(null);}}/>:null}
  </View>;
}
const styles=StyleSheet.create({
 avatar:{backgroundColor:colors.primaryFaint,overflow:"hidden",alignItems:"center",justifyContent:"center"},
 initials:{fontWeight:"800"},
});
