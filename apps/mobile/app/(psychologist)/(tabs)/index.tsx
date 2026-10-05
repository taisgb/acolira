import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { api } from "@/lib/api";
import { dateTime } from "@/lib/psychologist";
import type { Analytics, EmotionalRecord, Emotion, PatientSummary, SessionItem, Subscription } from "@/lib/types";
import { Brand, Card, Empty, ErrorText, Loading, Screen, Subtitle, Title, uiStyles } from "@/components/ui";
import { colors, spacing } from "@/theme/tokens";
import { useAuth } from "@/providers/auth-provider";

type Recent = { patient: PatientSummary; record?: EmotionalRecord; sessionItem?: SessionItem };

export default function PsychologistHome() {
  const router = useRouter();
  const { user } = useAuth();
  const [patients, setPatients] = useState<PatientSummary[]>([]);
  const [recent, setRecent] = useState<Recent[]>([]);
  const [emotions, setEmotions] = useState<Emotion[]>([]);
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const [patientRows, emotionRows, sub] = await Promise.all([
        api<PatientSummary[]>("/psychologist/patients?limit=100&offset=0"),
        api<Emotion[]>("/emotions"),
        api<Subscription>("/subscriptions/me").catch(() => null),
      ]);
      setPatients(patientRows); setEmotions(emotionRows); setSubscription(sub);
      const rows = await Promise.all(patientRows.slice(0, 5).map(async (patient) => {
        const [records, items] = await Promise.all([
          api<EmotionalRecord[]>(`/psychologist/patients/${patient.id}/emotional-records?limit=1&offset=0`).catch(() => []),
          api<SessionItem[]>(`/psychologist/patients/${patient.id}/session-items?limit=1&offset=0`).catch(() => []),
        ]);
        return { patient, record: records[0], sessionItem: items[0] };
      }));
      setRecent(rows.filter((row) => row.record || row.sessionItem));
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível carregar."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const emotionById = useMemo(() => new Map(emotions.map((emotion) => [emotion.id, emotion.name])), [emotions]);
  if (loading) return <Loading />;
  return <Screen>
    <Brand />
    <Title>Olá, {user?.displayName.split(" ")[0]}</Title>
    <Subtitle>Acompanhamento rápido dos seus pacientes pelo mobile.</Subtitle>
    {error ? <ErrorText message={error} /> : null}
    <View style={{ flexDirection: "row", gap: spacing.sm }}>
      <View style={{ flex: 1 }}><Card><Text style={uiStyles.cardTitle}>{patients.length}</Text><Text style={uiStyles.muted}>paciente(s) ativo(s)</Text></Card></View>
      <Pressable style={{ flex: 1 }} onPress={() => router.push("/(psychologist)/(tabs)/invitations")}><Card><Text style={uiStyles.cardTitle}>Convidar</Text><Text style={{ color: colors.primary, fontWeight: "700" }}>Novo paciente →</Text></Card></Pressable>
    </View>
    {subscription ? <Card><Text style={uiStyles.cardTitle}>{subscription.plan_name}</Text><Text style={uiStyles.muted}>{subscription.status === "TRIALING" ? `Teste até ${new Date(subscription.trial_ends_at).toLocaleDateString("pt-BR")}` : subscription.status === "BETA" ? "Participação no programa Beta" : subscription.status === "GUEST" ? "Plano Convidado" : `Status: ${subscription.status}`}</Text></Card> : null}
    <Text style={uiStyles.cardTitle}>Acompanhamento rápido</Text>
    {recent.length === 0 ? <Empty title="Sem registros recentes nesta visão" description="Abra a lista de pacientes para consultar o acompanhamento individual." /> : recent.map((row) => <Pressable key={row.patient.id} onPress={() => router.push({ pathname: "/patients/[id]", params: { id: row.patient.id } })}><Card>
      <Text style={uiStyles.cardTitle}>{row.patient.displayName}</Text>
      {row.record ? <Text>Registro: {emotionById.get(row.record.emotionId) ?? "Emoção"} · intensidade {row.record.intensity}/5</Text> : null}
      {row.record ? <Text style={uiStyles.muted}>{dateTime(row.record.occurredAt)}</Text> : null}
      {row.sessionItem ? <Text style={uiStyles.muted}>{row.sessionItem.type === "TEXT" ? "Novo item para próxima sessão" : `Novo áudio · ${Math.ceil(row.sessionItem.durationSeconds ?? 0)}s`}</Text> : null}
      <Text style={{ color: colors.primary, fontWeight: "700" }}>Abrir acompanhamento →</Text>
    </Card></Pressable>)}
    <Text style={uiStyles.muted}>Os indicadores do Acolira são descritivos e não produzem diagnóstico, risco ou recomendação clínica automática.</Text>
  </Screen>;
}
