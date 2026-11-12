import { ActivityIndicator, Text, View } from "react-native";
import { colors } from "@/theme/tokens";
import { styles } from "./styles";

/** `color` é opcional: telas da psicóloga passam o acento do tema; sem ele, verde institucional. */
export function Loading({ color }: { color?: string } = {}) {
  return <View style={styles.center}><ActivityIndicator color={color ?? colors.primary} /><Text style={styles.muted}>Carregando…</Text></View>;
}
