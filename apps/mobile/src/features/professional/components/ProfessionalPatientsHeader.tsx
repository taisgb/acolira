import { useState } from "react";
import { Pressable, StatusBar, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg";
import { OfficialAcoliraLogo } from "@/shared/ui/OfficialAcoliraLogo";
import { colors, radius, spacing } from "@/theme/tokens";

const CREAM = "#F8F6F1";
const cardShadow = { shadowColor: "#15352E", shadowOpacity: 0.06, shadowRadius: 14, shadowOffset: { width: 0, height: 4 }, elevation: 2 } as const;

// Recebe a mesma paleta autorizada da lista, após a confirmação do tema da conta.
export function ProfessionalPatientsHeader({ title, accent, soft, compact, unread, onNotifications, onInvite }: {
  title: string; accent: string; soft: string; compact: boolean; unread: string | null;
  onNotifications: () => void; onInvite: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [size, setSize] = useState({ width: 0, height: 0 });
  return <View
    style={[styles.header, compact && styles.headerCompact, { paddingTop: insets.top + 8 }]}
    onLayout={({ nativeEvent: { layout } }) => {
      setSize(previous => previous.width === layout.width && previous.height === layout.height
        ? previous : { width: layout.width, height: layout.height });
    }}
  >
    <StatusBar barStyle="light-content" backgroundColor={accent} />
    <Svg pointerEvents="none" accessible={false} style={StyleSheet.absoluteFill} width={size.width} height={size.height} viewBox="0 0 400 190" preserveAspectRatio="none">
      <Defs>
        <LinearGradient id="patients-brand-background" x1="0.75" y1="0" x2="0.25" y2="1">
          <Stop offset="0" stopColor={accent} />
          <Stop offset="0.26" stopColor={accent} stopOpacity={0.5} />
          <Stop offset="0.64" stopColor={soft} />
          <Stop offset="1" stopColor={CREAM} />
        </LinearGradient>
        <LinearGradient id="patients-brand-transition" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={CREAM} stopOpacity={0.62} />
          <Stop offset="1" stopColor={CREAM} />
        </LinearGradient>
      </Defs>
      <Rect width="400" height="190" fill="url(#patients-brand-background)" />
      <Path d="M0 110 C126 151 260 119 400 75 L400 190 L0 190 Z" fill="url(#patients-brand-transition)" />
    </Svg>
    <View style={styles.brandRow}>
      <View style={styles.brand}>
        <OfficialAcoliraLogo width={compact ? 116 : 126} />
        <View style={styles.spacePill}>
          <Text style={[styles.spacePillText, { color: accent }]}>ESPAÇO PROFISSIONAL</Text>
        </View>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={unread ? `Notificações, ${unread} não lidas` : "Notificações"} onPress={onNotifications} style={({ pressed }) => [styles.roundAction, pressed && styles.pressed]}>
        <Ionicons name="notifications-outline" size={22} color={accent} />
        {unread ? <View style={styles.unreadDot} /> : null}
      </Pressable>
    </View>
    <View style={styles.headline}>
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Convidar paciente" onPress={onInvite} style={({ pressed }) => [styles.invite, { backgroundColor: soft }, pressed && styles.pressed]}>
        <Ionicons name="person-add-outline" size={23} color={accent} />
      </Pressable>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 20, paddingBottom: 16, gap: 12, overflow: "hidden" },
  headerCompact: { paddingHorizontal: 14 },
  brandRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  brand: { flexShrink: 1, alignItems: "flex-start", gap: 4 },
  spacePill: { maxWidth: "100%", paddingHorizontal: 9, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: "rgba(255,255,255,0.78)" },
  spacePillText: { fontSize: 9, lineHeight: 13, fontWeight: "800", letterSpacing: 1 },
  roundAction: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.88)", ...cardShadow },
  unreadDot: { position: "absolute", top: 6, right: 7, width: 9, height: 9, borderRadius: 5, backgroundColor: "#F49C78", borderWidth: 2, borderColor: colors.surface },
  headline: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  title: { flex: 1, minWidth: 0, color: colors.text, fontSize: 28, lineHeight: 36, fontWeight: "800", letterSpacing: -0.7 },
  invite: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  pressed: { opacity: 0.78 },
});
