import { useCallback, useState } from "react";
import { Pressable, Text } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { api } from "@/lib/api";
import type { PatientSummary } from "@/lib/types";
import { Card, Empty, ErrorText, Loading, Screen, Subtitle, Title, uiStyles } from "@/components/ui";
import { colors } from "@/theme/tokens";

export default function PatientsScreen() {
  const router = useRouter();
  const [patients, setPatients] = useState<PatientSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { setPatients(await api<PatientSummary[]>("/psychologist/patients?limit=100&offset=0")); }
    catch (e) { setError(e instanceof Error ? e.message : "Não foi possível carregar."); }
    finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  if (loading) return <Loading />;
  return <Screen>
    <Title>Pacientes</Title>
    <Subtitle>Acesso apenas aos pacientes com vínculo autorizado com sua conta.</Subtitle>
    {error ? <ErrorText message={error} /> : null}
    {patients.length === 0 ? <Empty title="Nenhum paciente ativo" description="Envie um convite pelo aplicativo para iniciar um vínculo." /> : patients.map((p) => <Pressable key={p.id} onPress={() => router.push({ pathname: "/patients/[id]", params: { id: p.id } })}>
      <Card><Text style={uiStyles.cardTitle}>{p.displayName}</Text><Text style={uiStyles.muted}>Vínculo ativo · toque para acompanhar</Text><Text style={{ color: colors.primary, fontWeight: "700" }}>Abrir acompanhamento →</Text></Card>
    </Pressable>)}
  </Screen>;
}
