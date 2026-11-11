import Ionicons from "@expo/vector-icons/Ionicons";
import { Image, Pressable, StatusBar, StyleSheet, Text, View } from "react-native";
import { useState } from "react";
import Svg, { Path } from "react-native-svg";
import { ProfessionalPhotoAvatar } from "@/features/professional/profile/components/ProfessionalPhotoAvatar";
import { colors } from "@/theme/tokens";

// A cor sólida é compartilhada com a SafeAreaView da Home.
// Sem mistura de cores, gradiente, folhas, brilho radial ou overlay.
const INSTITUTIONAL_GREEN = colors.primary;
const PEACH = "#F39B7F";
const LOGO = require("../../../../../assets/professional/home/acolira-white.png");
const PAGE_BACKGROUND = "#F8F6F1";
const CURVE_HEIGHT = 96;

type Props = {
  compact: boolean;
  name: string;
  initials: string;
  hasUnread: boolean;
  unreadBadgeLabel?: string | null;
  topColor?: string;
  // Preservados como opcionais para compatibilidade com chamadas anteriores.
  accentColor?: string;
  personalized?: boolean;
  onNotifications: () => void;
  onProfile: () => void;
};

export function ProfessionalHomeHeader({
  compact,
  name,
  initials,
  hasUnread,
  unreadBadgeLabel,
  topColor = INSTITUTIONAL_GREEN,
  onNotifications,
  onProfile,
}: Props) {

  const [headerWidth, setHeaderWidth] = useState(0);

  return (
    <View
        style={[
          styles.hero,
          compact && styles.heroCompact,
          { backgroundColor: topColor },
        ]}
        onLayout={(event) => {
          const width = Math.round(event.nativeEvent.layout.width);

          setHeaderWidth((previous) =>
            previous === width ? previous : width
          );
        }}
    >
      <StatusBar barStyle="light-content" backgroundColor={topColor} />

      {headerWidth > 0 && (

      <Svg
        pointerEvents="none"
        accessible={false}
        style={styles.headerCurve}
        width={headerWidth}
        height={96}
        viewBox="0 0 390 96"
        preserveAspectRatio="none"
      >
        <Path
          d="
            M 0 62
            C 98 88, 292 88, 390 62
            L 390 96
            L 0 96
            Z
          "
          fill={PAGE_BACKGROUND}
        />
      </Svg>
    )}

      <View style={styles.topBar}>
        <Image
          source={LOGO}
          resizeMode="contain"
          style={[styles.logo, compact && styles.logoCompact]}
          accessible
          accessibilityLabel="Acolira"
        />

        <View style={styles.topActions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={hasUnread ? "Abrir atualizações não lidas" : "Abrir atualizações"}
            onPress={onNotifications}
            hitSlop={8}
            style={({ pressed }) => [styles.notificationButton, pressed && styles.pressed]}
          >
            <Ionicons name="notifications-outline" color="#FFFFFF" size={21} />
            {unreadBadgeLabel ? (
              <View style={styles.unreadNumber}>
                <Text style={styles.unreadNumberText}>{unreadBadgeLabel}</Text>
              </View>
            ) : hasUnread ? <View style={[styles.unreadDot, styles.unreadDotRed]} /> : null}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Abrir configurações"
            onPress={onProfile}
            hitSlop={5}
            style={({ pressed }) => [styles.avatar, pressed && styles.pressed]}
          >
            <ProfessionalPhotoAvatar initials={initials} size={compact ? 42 : 46} />
          </Pressable>
        </View>
      </View>

      <View style={styles.introduction}>
        <View style={styles.eyebrow}>
          <Text style={styles.eyebrowText} maxFontSizeMultiplier={1.25}>
            ESPAÇO PROFISSIONAL
          </Text>
        </View>
        <Text style={[styles.title, compact && styles.titleCompact]} maxFontSizeMultiplier={1.4}>
          {name ? `Olá, ${name}` : "Olá, profissional"}
        </Text>
        <Text style={[styles.description, compact && styles.descriptionCompact]} maxFontSizeMultiplier={1.4}>
          Acompanhe seus pacientes, registros e próximos passos com mais clareza e praticidade.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  unreadNumber: {
    position: "absolute", top: -5, right: -7, minWidth: 19, height: 19,
    borderRadius: 11, paddingHorizontal: 3, backgroundColor: "#CF3B49",
    alignItems: "center", justifyContent: "center",
    borderColor: "#FFFFFF", borderWidth: 1.5,
  },
  unreadNumberText: {
    color: "#FFFFFF", fontSize: 10, lineHeight: 13, fontWeight: "800", includeFontPadding: false,
  },
  unreadDotRed: { backgroundColor: "#CF3B49", borderColor: "#FFFFFF" },
  hero: {
    backgroundColor: INSTITUTIONAL_GREEN,
    paddingTop: 12,
    paddingHorizontal: 22,
    paddingBottom: 77,
    minHeight: 278,
    overflow: "hidden",
  },
  heroCompact: {
    paddingTop: 10,
    paddingHorizontal: 18,
    paddingBottom: 76,
    minHeight: 267,
  },
  topBar: {
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 9,
  },
  logo: { width: 182, height: 60, flexShrink: 1 },
  logoCompact: { width: 163, height: 54 },
  topActions: { flexDirection: "row", alignItems: "center", gap: 10 },
  notificationButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#FFFFFF24",
    justifyContent: "center",
    alignItems: "center",
  },
  unreadDot: {
    position: "absolute",
    top: 4,
    right: 3,
    width: 11,
    height: 11,
    borderRadius: 6,
    backgroundColor: PEACH,
    borderColor: INSTITUTIONAL_GREEN,
    borderWidth: 1.5,
  },
  avatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
    borderWidth: 2,
    borderColor: "#FFFFFF",
    backgroundColor: "#E9F0E7",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  headerCurve: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    height: CURVE_HEIGHT,
  },
  introduction: { marginTop: 6, alignItems: "flex-start" },
  eyebrow: {
    borderRadius: 22,
    backgroundColor: "#FFFFFF36",
    paddingVertical: 6,
    paddingHorizontal: 13,
  },
  eyebrowText: {
    color: "#F0F6F1",
    fontSize: 10.5,
    lineHeight: 14,
    fontWeight: "700",
    letterSpacing: 1.65,
    includeFontPadding: false,
  },
  title: {
    marginTop: 13,
    color: "#FFFFFF",
    fontSize: 32,
    lineHeight: 41,
    letterSpacing: -0.9,
    fontWeight: "800",
    includeFontPadding: false,
  },
  titleCompact: { fontSize: 29, lineHeight: 37 },
  description: {
    marginTop: 5,
    color: "#F1F6F1",
    fontSize: 14.5,
    lineHeight: 20,
    maxWidth: 290,
    includeFontPadding: false,
  },
  descriptionCompact: { fontSize: 13.5, lineHeight: 19, maxWidth: 250 },
  pressed: { opacity: 0.76 },
});
