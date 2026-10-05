import { useEffect, useState } from "react";
import { Text } from "react-native";
import { Button, Card, ErrorText, uiStyles } from "./ui";
import { enableRemoteNotifications, notificationPermissionStatus, unregisterCurrentPushDevice } from "@/lib/notifications";

export function PushNotificationCard() {
  const [status,setStatus]=useState("indeterminado");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [registered,setRegistered]=useState(false);
  useEffect(()=>{void notificationPermissionStatus().then(setStatus).catch(()=>undefined);},[]);
  async function enable(){setBusy(true);setError("");try{const next=await enableRemoteNotifications();setStatus(next);setRegistered(next==="granted");}catch(e){setError(e instanceof Error?e.message:"Não foi possível ativar notificações.");}finally{setBusy(false);}}
  async function disable(){setBusy(true);setError("");try{await unregisterCurrentPushDevice();setRegistered(false);}catch(e){setError(e instanceof Error?e.message:"Não foi possível desativar o dispositivo.");}finally{setBusy(false);}}
  return <Card>
    <Text style={uiStyles.cardTitle}>Notificações</Text>
    <Text style={uiStyles.muted}>Permissão do dispositivo: {status}. As notificações remotas usam apenas texto genérico e nunca incluem emoção, comentário, resposta terapêutica ou outro conteúdo clínico.</Text>
    {error?<ErrorText message={error}/>:null}
    <Button variant="secondary" disabled={busy} onPress={()=>void enable()}>{busy?"Atualizando…":"Ativar notificações no Acolira"}</Button>
    {(registered||status==="granted")?<Button variant="secondary" disabled={busy} onPress={()=>void disable()}>Desativar este dispositivo no Acolira</Button>:null}
    <Text style={uiStyles.muted}>A permissão do sistema operacional é gerenciada nas configurações do aparelho. Desativar aqui remove este dispositivo da entrega remota do Acolira.</Text>
  </Card>;
}
