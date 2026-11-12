import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { SafeAreaView } from "react-native-safe-area-context";
import { colors } from "@/theme/tokens";

export function BiometricLockScreen({ onUnlock, onPassword, busy, error }: {
  onUnlock(): void;
  onPassword(): void;
  busy: boolean;
  error: string;
}) {
  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.center}>
        <View style={styles.icon}><Ionicons name="finger-print-outline" size={45} color={colors.primary} /></View>
        <Text accessibilityRole="header" style={styles.title}>Acolira protegido</Text>
        <Text style={styles.text}>Confirme sua identidade para continuar seu acompanhamento.</Text>
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        <Pressable accessibilityRole="button" disabled={busy} onPress={onUnlock} style={[styles.primary, busy && styles.disabled]}>
          {busy ? <ActivityIndicator color={colors.textOnAction}/> : <><Ionicons name="finger-print-outline" size={21} color={colors.textOnAction}/><Text style={styles.primaryText}>Desbloquear com biometria</Text></>}
        </Pressable>
        <Pressable accessibilityRole="button" disabled={busy} onPress={onPassword} style={styles.secondary}>
          <Text style={styles.secondaryText}>Entrar com e-mail e senha</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  center: { flex: 1, justifyContent: "center", alignItems: "center", padding: 26, gap: 18 },
  icon: { width: 92, height: 92, borderRadius: 46, backgroundColor: colors.primaryFaint, justifyContent: "center", alignItems: "center" },
  title: { fontSize: 27, fontWeight: "800", color: colors.text, textAlign: "center" },
  text: { fontSize: 15, lineHeight: 23, color: colors.textMuted, textAlign: "center" },
  error: { fontSize: 13, lineHeight: 20, color: colors.danger, textAlign: "center" },
  primary: { minHeight: 54, width: "100%", maxWidth: 340, borderRadius: 16, backgroundColor: colors.primary, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 },
  disabled: { opacity: .55 },
  primaryText: { color: colors.textOnAction, fontSize: 14, fontWeight: "700" },
  secondary: { minHeight: 48, justifyContent: "center", alignItems: "center" },
  secondaryText: { color: colors.primary, fontSize: 14, fontWeight: "700", textDecorationLine: "underline" },
});
