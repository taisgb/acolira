import type { ProfessionalSpace } from "@/lib/types";
type Draft = Pick<ProfessionalSpace,"spaceName"|"welcomeMessage"|"publicBio"|"guidance"|"registration"|"showCrp"|"showBio"|"active"|"siteUrl"|"schedulingUrl"|"whatsappUrl"|"instagramUrl"|"accentTheme"|"accentHex"|"slug">;
const textLimits = {spaceName:80,welcomeMessage:240,publicBio:400,guidance:500,registration:40,siteUrl:500,schedulingUrl:500,whatsappUrl:500,instagramUrl:500,slug:40} as const;
export function spaceSnapshot(value: Draft) {
  return JSON.stringify([...Object.keys(textLimits).map(key => (value[key as keyof typeof textLimits] ?? "").trim()),value.showCrp,value.showBio,value.active,value.accentTheme,value.accentHex?.toUpperCase() || null]);
}
export function spaceFormErrors(value: Draft) {
  const errors: Record<string,string> = {};
  if(value.accentHex && !/^#[0-9a-f]{6}$/i.test(value.accentHex)) errors.accentHex="Informe uma cor no formato #RRGGBB.";
  for (const [key, limit] of Object.entries(textLimits)) {
    const text=(value[key as keyof typeof textLimits] ?? "").trim();
    if(text.length>limit) errors[key]=`Use até ${limit} caracteres.`;
    if((key === "spaceName" || key === "registration") && text.length === 1) errors[key]="Use pelo menos 2 caracteres.";
    if(key.endsWith("Url") && text) {
      try { const url=new URL(text); if(url.protocol !== "https:") throw new Error(); }
      catch { errors[key]="Informe um endereço completo começando com https://."; }
    }
  }
  if(value.slug && !/^[a-z](?![a-z0-9-]*--)[a-z0-9-]{1,38}[a-z0-9]$/.test(value.slug.trim())) errors.slug="Use de 3 a 40 caracteres: letras minúsculas, números e hífen, sem hífens duplicados ou nas extremidades.";
  return errors;
}
