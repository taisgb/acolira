import { ActivityIndicator, Text, View } from "react-native";
import { colors } from "@/theme/tokens";
import { styles } from "./styles";

export function Loading() {
  return <View style={styles.center}><ActivityIndicator color={colors.primary} /><Text style={styles.muted}>Carregando…</Text></View>;
}
