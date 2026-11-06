import { EmotionFace } from "@/features/emotions/components/EmotionFace";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { api } from "@/lib/api";
import { dateTime } from "@/features/professional/model/psychologist";
import type { EmotionalRecord, Emotion, PatientSummary, Subscription } from "@/lib/types";
import { Brand, Empty, ErrorText, Screen, SectionHeader, Skeleton, Subtitle, TextButton, Title } from "@/shared/ui";
import { colors, radius, spacing } from "@/theme/tokens";
import { useAuth } from "@/providers/auth-provider";
import { emotionLook } from "@/features/emotions/model/emotion-presentation";

type Recent = { patient: PatientSummary; record?: EmotionalRecord };

export default function PsychologistHome() {
  const router = useRouter(); const { user } = useAuth();
  const [patients, setPatients] = useState<PatientSummary[]>([]); const [recent, setRecent] = useState<Recent[]>([]); const [emotions, setEmotions] = useState<Emotion[]>([]); const [subscription, setSubscription] = useState<Subscription | null>(null); const [loading, setLoading] = useState(true); const [error, setError] = useState("");
  const load = useCallback(async () => { setLoading(true); setError(""); try {
    const [patientRows, emotionRows, sub] = await Promise.all([api<PatientSummary[]>("/psychologist/patients?limit=100&offset=0"), api<Emotion[]>("/emotions/history"), api<Subscription>("/subscriptions/me").catch(() => null)]);
    setPatients(patientRows); setEmotions(emotionRows); setSubscription(sub);
    const rows = await Promise.all(patientRows.slice(0, 5).map(async (patient) => { const records = await api<EmotionalRecord[]>(`/psychologist/patients/${patient.id}/emotional-records?limit=1&offset=0`).catch(() => []); return { patient, record: records[0] }; }));
    setRecent(rows.filter((row) => row.record));
  } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível carregar."); } finally { setLoading(false); } }, []);
  useEffect(() => { void load(); }, [load]);
  const emotionById = useMemo(() => new Map(emotions.map((emotion) => [emotion.id, emotion])), [emotions]);
  const firstName = user?.displayName?.trim().split(" ")[0] || "";
  return <Screen>
    <Brand />
    <View style={styles.heading}><Title>{firstName ? `Olá, ${firstName}` : "Visão geral"}</Title><Subtitle>Veja o que mudou nos acompanhamentos e continue de onde parou.</Subtitle></View>
    {error ? <View style={styles.errorWrap}><ErrorText message={error} /><TextButton onPress={() => void load()}>Tentar novamente</TextButton></View> : null}

    {loading ? <View style={styles.homeSkeleton}><View style={styles.metrics}><Skeleton height={92} style={styles.skeletonFlex} /><Skeleton height={92} style={styles.skeletonFlex} /></View><Skeleton height={54} /><Skeleton height={48} /><Skeleton height={72} /><Skeleton height={72} /></View> : <>
    <View style={styles.metrics}>
      <View style={styles.metric}><Text style={styles.metricValue}>{patients.length}</Text><Text style={styles.metricLabel}>{patients.length === 1 ? "paciente ativo" : "pacientes ativos"}</Text></View>
      <Pressable style={({ pressed }) => [styles.invite, pressed && styles.pressed]} onPress={() => router.push("/(psychologist)/(tabs)/invitations")}><View style={styles.inviteMark}><Ionicons name="person-add-outline" size={22} color={colors.primary} /></View><View><Text style={styles.inviteTitle}>Convidar</Text><Text style={styles.inviteLabel}>Novo paciente</Text></View></Pressable>
    </View>

    {subscription ? <Pressable accessibilityRole="button" onPress={() => router.push("/(psychologist)/account/billing" as never)} style={({ pressed }) => [styles.plan, pressed && styles.pressed]}><View style={styles.planCopy}><Text style={styles.planTitle}>{subscription.plan_name}</Text><Text style={styles.planText}>{subscription.status === "TRIALING" ? `Teste até ${new Date(subscription.trial_ends_at).toLocaleDateString("pt-BR")}` : subscription.status === "BETA" ? "Participação no programa Beta" : subscription.status === "GUEST" ? "Plano Convidado" : `Status: ${subscription.status}`}</Text></View><Ionicons name="chevron-forward" size={18} color={colors.textSubtle} /></Pressable> : null}

    <SectionHeader title="Atividade recente" action="Ver pacientes" onAction={() => router.push("/(psychologist)/(tabs)/patients")} />
    {recent.length === 0 ? <Empty title="Nada novo por aqui" description="Quando houver novos registros emocionais, eles aparecerão nesta visão." /> : <View style={styles.list}>{recent.map((row) => <Pressable key={row.patient.id} onPress={() => router.push({ pathname: "/patients/[id]", params: { id: row.patient.id } })} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <View style={styles.avatar}><Text style={styles.avatarText}>{row.patient.displayName.slice(0, 1).toUpperCase()}</Text></View>
      {row.record ? <View style={[styles.recentEmotionIcon, { backgroundColor: emotionLook(emotionById.get(row.record.emotionId)?.code ?? "").background }]}><EmotionFace code={emotionById.get(row.record.emotionId)?.code ?? ""} size={18} color={emotionLook(emotionById.get(row.record.emotionId)?.code ?? "").foreground}/></View> : null}
      <View style={styles.rowCopy}><Text style={styles.rowTitle}>{row.patient.displayName}</Text>{row.record ? <Text style={styles.rowMain}>{emotionById.get(row.record.emotionId)?.name ?? "Emoção"} · intensidade {row.record.intensity}/5</Text> : null}{row.record ? <Text style={styles.rowDate}>{dateTime(row.record.occurredAt)}</Text> : null}</View><Ionicons name="chevron-forward" size={19} color={colors.textSubtle} />
    </Pressable>)}</View>}
    <Text style={styles.disclaimer}>Os indicadores são descritivos e não produzem diagnóstico, risco ou recomendação clínica automática.</Text>
    </>}
  </Screen>;
}

const styles = StyleSheet.create({
  recentEmotionIcon: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  heading: { gap: spacing.xs }, metrics: { flexDirection: "row", gap: spacing.sm }, metric: { flex: 1, minHeight: 92, justifyContent: "center", padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.primaryFaint }, metricValue: { color: colors.text, fontSize: 28, fontWeight: "800" }, metricLabel: { color: colors.textMuted, fontSize: 13 }, invite: { flex: 1.2, minHeight: 92, flexDirection: "row", gap: spacing.sm, alignItems: "center", padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }, inviteMark: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: colors.primaryFaint }, inviteTitle: { color: colors.text, fontSize: 16, fontWeight: "700" }, inviteLabel: { color: colors.primary, fontSize: 13, fontWeight: "700" }, plan: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: spacing.md, paddingVertical: spacing.sm, paddingHorizontal: spacing.md, borderRadius: radius.md, backgroundColor: colors.surfaceWarm }, planCopy: { flex: 1, gap: 2 }, planTitle: { color: colors.text, fontSize: 14, fontWeight: "700" }, planText: { color: colors.textMuted, fontSize: 12, flexShrink: 1 }, list: { borderTopWidth: 1, borderTopColor: colors.border }, row: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border }, avatar: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: colors.primarySoft }, avatarText: { color: colors.primary, fontSize: 15, fontWeight: "800" }, rowCopy: { flex: 1, gap: 2 }, rowTitle: { color: colors.text, fontSize: 15, fontWeight: "700" }, rowMain: { color: colors.text, fontSize: 13 }, rowNote: { color: colors.primary, fontSize: 12, fontWeight: "600" }, rowDate: { color: colors.textSubtle, fontSize: 11 }, errorWrap: { gap: 2 }, homeSkeleton: { gap: spacing.md }, skeletonFlex: { flex: 1 }, disclaimer: { color: colors.textSubtle, fontSize: 11, lineHeight: 16, paddingTop: spacing.xs }, pressed: { opacity: 0.7 },
});
