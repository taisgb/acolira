import { mobileEnvironment } from "./environment";

const invitationTokenPattern=/^[A-Za-z0-9_-]{43}$/;
export function invitationTokenFromUrl(value:string|null|undefined){
  if(!value)return null;
  try{
    const url=new URL(value);
    const trustedWeb=url.protocol==="https:"&&url.host===mobileEnvironment.linkHost&&!url.username&&!url.password&&url.pathname==="/accept-invitation";
    const trustedScheme=url.protocol==="acolira:"&&!url.username&&!url.password&&!url.port&&((url.hostname==="invite"&&(url.pathname===""||url.pathname==="/"))||(!url.hostname&&url.pathname==="/invite"));
    if(!trustedWeb&&!trustedScheme)return null;
    const fragment=new URLSearchParams(url.hash.startsWith("#")?url.hash.slice(1):url.hash);
    const token=fragment.get("token")??url.searchParams.get("token")??"";
    return invitationTokenPattern.test(token)?token:null;
  }catch{return null;}
}
