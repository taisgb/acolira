import { Children, type ComponentProps, type ReactNode } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors } from "@/theme/tokens";

/**
 * Cards independentes, conforme a referência aprovada. A embalagem visual
 * também funciona para PushNotificationSetting e BiometricSetting existentes,
 * sem alterar o comportamento ou os componentes compartilhados do app.
 */
export function ProfileGroup({ children }: { children: ReactNode }) {
  return (
    <View style={styles.group}>
      {Children.toArray(children).map((child, index) => (
        <View key={index} style={styles.card}>{child}</View>
      ))}
    </View>
  );
}

export function ProfileItem({
  icon,
  title,
  description,
  trailing,
  onPress,
  last: _last = false,
  danger = false,
  accentColor,
}: {
  icon: ComponentProps<typeof Ionicons>["name"];
  title: string;
  description?: string;
  trailing?: ReactNode;
  onPress?: () => void;
  last?: boolean;
  danger?: boolean;
  accentColor?: string;
}) {
  const primary = danger ? colors.danger : accentColor ?? colors.primary;
  const contents = (
    <>
      <View style={styles.iconBox} importantForAccessibility="no">
        <Ionicons name={icon} size={22} color={primary} />
      </View>
      <View style={styles.details}>
        <Text style={[styles.title, danger && styles.danger]}>{title}</Text>
        {description ? <Text style={styles.description}>{description}</Text> : null}
      </View>
      {trailing ?? (onPress ? <Ionicons name="chevron-forward" size={19} color={colors.textSubtle} /> : null)}
    </>
  );
  if (!onPress) return <View style={styles.item}>{contents}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={description ? `${title}. ${description}` : title}
      onPress={onPress}
      style={({ pressed }) => [styles.item, pressed && styles.pressed]}
    >
      {contents}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  group: { gap: 9 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
    shadowColor: "#173B30",
    shadowOpacity: 0.025,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 1,
  },
  item: { minHeight: 68, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 15, paddingVertical: 13 },
  pressed: { backgroundColor: colors.primaryFaint },
  iconBox: { width: 35, height: 35, alignItems: "center", justifyContent: "center" },
  details: { flex: 1, minWidth: 0, gap: 3 },
  title: { color: colors.text, fontSize: 14.5, lineHeight: 20, fontWeight: "700" },
  description: { color: colors.textMuted, fontSize: 12, lineHeight: 18 },
  danger: { color: colors.danger },
});
