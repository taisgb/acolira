import { Text } from "react-native";
import { Card, uiStyles } from "@/components/ui";

export function RemoteAudio(_props: { getUrl(): Promise<string> }) {
  return <Card muted><Text style={uiStyles.muted}>A reprodução de áudio é validada no aplicativo instalado.</Text></Card>;
}
