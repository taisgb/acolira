"use client";

import Image from "next/image";
import {useState} from "react";

/** Images are fetched through authenticated, no-store BFF. No direct public URL. */
export function PatientPhotoBadge({id,name,available,className="avatar"}:{
  id:string;name:string;available:boolean;className?:string;
}){
  const [failed,setFailed]=useState(false);
  const initials=name.trim().split(/\s+/).slice(0,2).map(part=>part[0]??"").join("").toLocaleUpperCase("pt-BR");
  return <span className={className} aria-hidden="true" style={{position:"relative",overflow:"hidden"}}>
    {initials}
    {available&&!failed?<Image
      unoptimized alt="" width={52} height={52}
      src={`/api/backend/psychologist/patients/${encodeURIComponent(id)}/photo`}
      style={{position:"absolute",inset:0,width:"100%",height:"100%",objectFit:"cover",borderRadius:"inherit"}}
      onError={()=>setFailed(true)}/>:null}
  </span>;
}
