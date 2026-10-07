import { useCallback, useEffect, useMemo, useState } from "react";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { api } from "@/lib/api";
import type { Emotion, EmotionalRecord, Relationship, SessionItem } from "@/lib/types";
import { EmotionHistoryItem } from "@/components/emotion-history-item";
import { Brand, Empty, ErrorText, Loading, Screen, SectionHeader } from "@/components/ui";
import { PatientSpaceHero } from "@/components/professional-space-brand";
import { useAuth } from "@/providers/auth-provider";
import { useProfessionalSpace } from "@/providers/professional-space-provider";
import { colors, radius, spacing } from "@/theme/tokens";

export default function PatientHome() {
  const { user } = useAuth();
  const { space, palette } = useProfessionalSpace();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [records, setRecords] = useState<EmotionalRecord[]>([]);
  const [relationships, setRelationships] = useState<Relationship[]>([]);
  const [items, setItems] = useState<SessionItem[]>([]);
  const [emotions, setEmotions] = useState<Emotion[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [recordRows, relationshipRows, sessionRows, emotionRows] = await Promise.all([
        api<EmotionalRecord[]>("/emotional-records?limit=3"),
        api<Relationship[]>("/relationships?limit=10"),
        api<SessionItem[]>("/session-items?limit=3"),
        api<Emotion[]>("/emotions"),
      ]);
      setRecords(recordRows);
      setRelationships(relationshipRows);
      setItems(sessionRows);
      setEmotions(emotionRows);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível carregar.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const byId = useMemo(() => new Map(emotions.map((emotion) => [emotion.id, emotion])), [emotions]);
  const variants = useMemo(
    () => new Map(emotions.flatMap((emotion) => emotion.variants.map((variant) => [variant.id, variant.name] as const))),
    [emotions],
  );
  const active = relationships.find((relationship) => relationship.status === "ACTIVE");
  const firstName = user?.displayName.trim().split(/\s+/)[0] || "";

  if (loading) return <Loading />;

  return (
    <Screen>
      <View style={styles.top}>
        <Brand />
        {space ? <PatientSpaceHero /> : null}
        <View style={styles.greeting}>
          <Text style={[styles.eyebrow, { color: palette.strong }]}>HOJE</Text>
          <Text style={styles.title}>{firstName ? `Olá, ${firstName}` : "Olá"}</Text>
          <Text style={styles.subtitle}>Um registro rápido pode ajudar você a perceber padrões ao longo do tempo.</Text>
        </View>
      </View>

      {error ? <ErrorText message={error} /> : null}

      {space?.guidance ? (
        <View style={[styles.guidanceCard, { borderColor: palette.border, backgroundColor: palette.faint }]}>
          <Text style={[styles.guidanceLabel, { color: palette.strong }]}>ORIENTAÇÃO PARA VOCÊ</Text>
          <Text style={styles.guidanceText}>{space.guidance}</Text>
        </View>
      ) : null}

      <Pressable
        accessibilityRole="button"
        onPress={() => router.push("/(patient)/record/new")}
        style={({ pressed }) => [styles.checkInCard, { backgroundColor: palette.strong, shadowColor: palette.strong }, pressed && styles.pressed]}
      >
        <View style={styles.checkInIcon}><Text style={styles.checkInIconText}>✦</Text></View>
        <View style={styles.checkInCopy}>
          <Text style={styles.checkInKicker}>CHECK-IN EMOCIONAL</Text>
          <Text style={styles.checkInTitle}>Como você está agora?</Text>
          <Text style={styles.checkInText}>Leva menos de um minuto.</Text>
        </View>
        <Text style={styles.arrow}>→</Text>
      </Pressable>

      {!active ? (
        <View style={styles.notice}>
          <View style={styles.noticeDot} />
          <View style={styles.noticeCopy}>
            <Text style={styles.noticeTitle}>Sem vínculo profissional ativo</Text>
            <Text style={styles.noticeText}>Seus registros continuam disponíveis para você normalmente.</Text>
          </View>
        </View>
      ) : null}

      <View style={styles.section}>
        <SectionHeader title="Últimos registros" action="Ver histórico" accentColor={palette.strong} onAction={() => router.push("/(patient)/(tabs)/history")} />
        {records.length === 0 ? (
          <Empty title="Nenhum registro ainda" description="Seu histórico aparecerá aqui depois do primeiro registro." />
        ) : (
          <View style={styles.recordList}>
            {records.map((record, index) => {
              const emotion = byId.get(record.emotionId);
              const variantName = record.emotionVariantId ? variants.get(record.emotionVariantId) : null;
              return (
                <EmotionHistoryItem
                  key={record.id}
                  compact
                  divider={index !== records.length - 1}
                  emotionName={emotion?.name ?? "Emoção registrada"}
                  variantName={variantName}
                  intensity={record.intensity}
                  occurredAt={record.occurredAt}
                  context={record.context}
                  onPress={() => router.push({ pathname: "/record/[id]/edit", params: { id: record.id } })}
                />
              );
            })}
          </View>
        )}
      </View>

      <Pressable
        accessibilityRole="button"
        onPress={() => router.push("/(patient)/(tabs)/session")}
        style={({ pressed }) => [styles.sessionCard, { backgroundColor: palette.faint, borderColor: palette.border }, pressed && styles.pressed]}
      >
        <View style={styles.sessionHeader}>
          <View style={[styles.sessionIcon, { backgroundColor: palette.soft }]}><Text style={[styles.sessionIconText, { color: palette.strong }]}>◇</Text></View>
          <Text style={styles.sessionTitle}>Para falar na próxima sessão</Text>
          <Text style={[styles.arrowSmall, { color: palette.strong }]}>→</Text>
        </View>
        <Text style={styles.sessionText}>
          {items.length ? `${items.length} ${items.length === 1 ? "item recente" : "itens recentes"}. ` : "Nenhum item recente. "}
          Privado para você. Só você pode visualizar este conteúdo.
        </Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { gap: spacing.lg, paddingBottom: spacing.xs },
  greeting: { gap: 3 },
  eyebrow: { color: colors.primary, fontSize: 11, fontWeight: "800", letterSpacing: 1.2 },
  title: { color: colors.text, fontSize: 30, lineHeight: 35, fontWeight: "700", letterSpacing: -0.9 },
  subtitle: { color: colors.textMuted, fontSize: 14, lineHeight: 21, maxWidth: 330 },
  guidanceCard: { gap: 5, borderRadius: radius.md, borderWidth: 1, padding: spacing.md },
  guidanceLabel: { fontSize: 10, lineHeight: 14, fontWeight: "900", letterSpacing: 0.9 },
  guidanceText: { color: colors.textMuted, fontSize: 13, lineHeight: 19 },
  checkInCard: { minHeight: 116, flexDirection: "row", alignItems: "center", gap: spacing.md, borderRadius: radius.lg, padding: spacing.md, backgroundColor: colors.primary, shadowColor: colors.primary, shadowOpacity: 0.15, shadowRadius: 14, shadowOffset: { width: 0, height: 7 }, elevation: 4 },
  checkInIcon: { width: 50, height: 50, borderRadius: radius.pill, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.14)" },
  checkInIconText: { color: "#FFFFFF", fontSize: 24 },
  checkInCopy: { flex: 1, gap: 2 },
  checkInKicker: { color: "rgba(255,255,255,0.68)", fontSize: 10, fontWeight: "800", letterSpacing: 0.9 },
  checkInTitle: { color: "#FFFFFF", fontSize: 19, lineHeight: 24, fontWeight: "700" },
  checkInText: { color: "rgba(255,255,255,0.78)", fontSize: 13 },
  arrow: { color: "#FFFFFF", fontSize: 24, fontWeight: "400" },
  notice: { flexDirection: "row", gap: spacing.sm, alignItems: "flex-start", borderRadius: radius.md, padding: 13, backgroundColor: colors.surfaceWarm },
  noticeDot: { width: 8, height: 8, borderRadius: radius.pill, backgroundColor: colors.warning, marginTop: 6 },
  noticeCopy: { flex: 1, gap: 2 },
  noticeTitle: { color: colors.text, fontSize: 13, fontWeight: "700" },
  noticeText: { color: colors.textMuted, fontSize: 12, lineHeight: 18 },
  section: { gap: spacing.sm },
  recordList: { borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, overflow: "hidden" },
  sessionCard: { gap: spacing.sm, borderRadius: radius.lg, padding: spacing.md, backgroundColor: colors.primaryFaint, borderWidth: 1, borderColor: colors.primarySoft },
  sessionHeader: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  sessionIcon: { width: 38, height: 38, borderRadius: radius.pill, backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" },
  sessionIconText: { color: colors.primary, fontSize: 19 },
  sessionTitle: { flex: 1, color: colors.text, fontSize: 16, fontWeight: "700" },
  arrowSmall: { color: colors.primary, fontSize: 20 },
  sessionText: { color: colors.textMuted, fontSize: 13, lineHeight: 19, paddingLeft: 48 },
  pressed: { opacity: 0.78 },
});
