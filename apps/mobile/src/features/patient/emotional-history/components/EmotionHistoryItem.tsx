import { EmotionFace } from "@/features/emotions/components/EmotionFace";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, StyleSheet, Text, View, type GestureResponderEvent } from "react-native";
import { emotionLook, formatRelativeRecordDate, intensityLabel } from "@/features/emotions/model/emotion-presentation";
import { hapticSelection } from "@/lib/haptics";
import { colors, radius, spacing } from "@/theme/tokens";
import { contextLabels } from "@/features/emotions/components/ContextCategories";

export function EmotionHistoryItem({
  emotionName,
  variantName,
  intensity,
  occurredAt,
  context,
  contextTags = [],
  dateLabel,
  compact = false,
  divider = false,
  onPress,
  onMorePress,
}: {
  emotionName: string;
  variantName?: string | null;
  intensity: number;
  occurredAt: string;
  context?: string | null;
  contextTags?: string[];
  dateLabel?: string;
  compact?: boolean;
  divider?: boolean;
  onPress(): void;
  onMorePress?: () => void;
}) {
  const look = emotionLook(emotionName);
  const strength = intensityLabel(intensity);
  const meta = dateLabel ?? formatRelativeRecordDate(occurredAt);
  const hasContext = Boolean(context?.trim());
  const categoryNames = contextTags.map(tag => contextLabels[tag] ?? tag);

  function open() {
    hapticSelection();
    onPress();
  }

  function more(event: GestureResponderEvent) {
    event.stopPropagation();
    hapticSelection();
    onMorePress?.();
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${emotionName}, intensidade ${strength}, ${intensity} de 5, ${meta}${hasContext ? ", com comentário" : ""}${categoryNames.length ? `, áreas relacionadas: ${categoryNames.join(", ")}` : ""}`}
      accessibilityHint="Abre este registro emocional"
      onPress={open}
      style={({ pressed }) => [
        styles.row,
        compact && styles.rowCompact,
        divider && styles.divider,
        pressed && styles.pressed,
      ]}
    >
      <View style={[styles.icon, { backgroundColor: look.background }]}>
        <EmotionFace code={emotionName} size={compact ? 19 : 20} color={look.foreground} />
      </View>

      <View style={styles.copy}>
        <Text numberOfLines={1} style={styles.title}>{emotionName}</Text>
        <Text numberOfLines={1} style={styles.meta}>
          {variantName ? `${variantName} · ${meta}` : meta}
        </Text>
        {hasContext && !compact ? (
          <View style={styles.commentMeta}>
            <Ionicons name="chatbubble-ellipses-outline" size={13} color={colors.textMuted} />
            <Text style={styles.commentText}>Com comentário</Text>
          </View>
        ) : null}
        {!compact && categoryNames.length > 0 && (
          <View style={styles.contextTags} accessibilityLabel={`Áreas relacionadas: ${categoryNames.join(", ")}`}>
            {categoryNames.map((label, index) => <Text key={`${contextTags[index]}-${index}`} style={styles.contextTag}>{label}</Text>)}
          </View>
        )}
      </View>

      <View style={styles.trailing}>
        <View style={styles.intensity}>
          <Text numberOfLines={1} adjustsFontSizeToFit style={styles.intensityLabel}>{strength}</Text>
          <Text style={styles.intensityValue}>{intensity}/5</Text>
        </View>
        {onMorePress ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Mais ações para ${emotionName}`}
            hitSlop={8}
            onPress={more}
            style={({ pressed }) => [styles.more, pressed && styles.morePressed]}
          >
            <Ionicons name="ellipsis-horizontal" size={18} color={colors.textMuted} />
          </Pressable>
        ) : null}
        <Ionicons name="chevron-forward" size={17} color={colors.textSubtle} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 82,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    backgroundColor: colors.surface,
  },
  rowCompact: { minHeight: 72, paddingVertical: 10 },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  pressed: { backgroundColor: colors.primaryFaint },
  icon: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  title: { color: colors.text, fontSize: 15, lineHeight: 20, fontWeight: "700" },
  meta: { color: colors.textSubtle, fontSize: 11, lineHeight: 16 },
  commentMeta: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 },
  commentText: { color: colors.textMuted, fontSize: 11, lineHeight: 15 },
  contextTags: { flexDirection: "row", flexWrap: "wrap", gap: 5, marginTop: 6 },
  contextTag: { color: colors.primary, fontSize: 10, fontWeight: "600", backgroundColor: colors.primaryFaint, paddingHorizontal: 8, paddingVertical: 4, borderRadius: radius.pill, overflow: "hidden" },
  trailing: { flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 0 },
  intensity: { minWidth: 58, alignItems: "flex-end", gap: 1 },
  intensityLabel: { maxWidth: 72, color: colors.textMuted, fontSize: 10, lineHeight: 14, fontWeight: "700" },
  intensityValue: { color: colors.primary, fontSize: 12, lineHeight: 16, fontWeight: "800" },
  more: { width: 32, height: 36, alignItems: "center", justifyContent: "center", borderRadius: radius.pill },
  morePressed: { backgroundColor: colors.surfaceMuted },
});
