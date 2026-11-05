import { Text } from "react-native";
import { Card, uiStyles } from "@/components/ui";
import type { SpacePalette } from "@/lib/professional-space";

export function RemoteAudio(_props: { getAudio(): Promise<ArrayBuffer>; palette?: SpacePalette }) {
  return <Card muted><Text style={uiStyles.muted}>A reprodução de áudio é validada no aplicativo instalado.</Text></Card>;
}
