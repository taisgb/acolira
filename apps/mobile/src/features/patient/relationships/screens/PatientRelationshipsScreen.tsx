import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Text, View } from "react-native";
import { router } from "expo-router";
import { api } from "@/lib/api";
import type { HistoryConsent, HistoryScope, Relationship } from "@/lib/types";
import { Button, Card, Empty, ErrorText, Loading, Screen, Subtitle, Title, uiStyles } from "@/shared/ui";
import { PatientSpaceBar } from "@/features/professional-space/components/ProfessionalSpaceBrand";
import { spacing } from "@/theme/tokens";
import { useProfessionalSpace } from "@/providers/professional-space-provider";

const scopes: { value: HistoryScope; label: string; description: string }[] = [
  { value: "NONE", label: "Somente a partir do vínculo", description: "Não compartilhar registros anteriores ao início deste vínculo." },
  { value: "LAST_30_DAYS", label: "Últimos 30 dias anteriores", description: "Compartilhar também os 30 dias anteriores ao vínculo." },
  { value: "LAST_90_DAYS", label: "Últimos 90 dias anteriores", description: "Compartilhar também os 90 dias anteriores ao vínculo." },
  { value: "ALL_HISTORY", label: "Todo o histórico anterior", description: "Compartilhar todos os registros anteriores disponíveis." },
];

export default function RelationshipsScreen() {
  const { palette } = useProfessionalSpace();
  const [relationships, setRelationships] = useState<Relationship[]>([]);
  const [consents, setConsents] = useState<HistoryConsent[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const [r, c] = await Promise.all([api<Relationship[]>("/relationships?limit=100"), api<HistoryConsent[]>("/consents?limit=100")]);
      setRelationships(r); setConsents(c);
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível carregar seus vínculos."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const consentByRelationship = useMemo(() => new Map(consents.filter(c => !c.revokedAt).map(c => [c.relationshipId, c])), [consents]);

  function confirmScope(relationship: Relationship, scope: HistoryScope) {
    const copy = scopes.find(s => s.value === scope)!;
    Alert.alert(copy.label, `${copy.description}\n\nEsta escolha vale apenas para o vínculo atual.`, [
      { text: "Cancelar", style: "cancel" },
      { text: "Confirmar", onPress: () => void changeScope(relationship.id, scope) },
    ]);
  }
  async function changeScope(id: string, scope: HistoryScope) {
    setBusy(id); setError("");
    try {
      if (scope === "NONE") await api(`/relationships/${id}/history-consent`, { method: "DELETE" });
      else await api(`/relationships/${id}/history-consent`, { method: "PUT", body: JSON.stringify({ scope }) });
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível atualizar o consentimento."); }
    finally { setBusy(""); }
  }
  function confirmEnd(relationship: Relationship) {
    Alert.alert("Encerrar vínculo", "Quem acompanha você perderá o acesso aos seus dados na próxima consulta. Sua conta, seus registros e suas atividades serão preservados.", [
      { text: "Cancelar", style: "cancel" },
      { text: "Encerrar vínculo", style: "destructive", onPress: () => void endRelationship(relationship.id) },
    ]);
  }
  async function endRelationship(id: string) {
    setBusy(id); setError("");
    try { await api<void>(`/relationships/${id}/end`, { method: "POST" }); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : "Não foi possível encerrar o vínculo."); }
    finally { setBusy(""); }
  }

  if (loading) return <Loading />;
  return <Screen>
    <PatientSpaceBar />
    <Title>Meu acompanhamento</Title>
    <Subtitle>Você controla o acesso ao histórico anterior. Um novo vínculo nunca herda automaticamente o consentimento de outro.</Subtitle>
    {error ? <ErrorText message={error} /> : null}
    {relationships.length === 0 ? <Empty title="Sem vínculo" description="Você pode continuar usando o Acolira e registrar emoções mesmo sem vínculo profissional ativo." /> : relationships.map(r => {
      const current = consentByRelationship.get(r.id)?.scope ?? "NONE";
      return <Card key={r.id}>
        <Text style={uiStyles.cardTitle}>{r.status === "ACTIVE" ? "Vínculo ativo" : "Vínculo encerrado"}</Text>
        <Text style={uiStyles.muted}>Início: {new Date(r.startedAt).toLocaleDateString("pt-BR")}</Text>
        <Text style={uiStyles.muted}>Histórico atualmente acessível desde {new Date(r.historyAccessFrom).toLocaleDateString("pt-BR")}.</Text>
        {r.status === "ACTIVE" ? <>
          <Text style={uiStyles.cardTitle}>Histórico anterior</Text>
          <View style={{ gap: spacing.sm }}>{scopes.map(scope => <Button key={scope.value}
          variant={current === scope.value ? "primary" : "secondary"} accentColor={palette.strong} disabled={busy === r.id} onPress={() =>
          confirmScope(r, scope.value)}>{current === scope.value ? `✓ ${scope.label}` : scope.label}</Button>)}</View>
          <Button variant="danger" disabled={busy === r.id} onPress={() => confirmEnd(r)}>Encerrar vínculo</Button>
        </> : r.endedAt ? <Text style={uiStyles.muted}>Encerrado em {new Date(r.endedAt).toLocaleDateString("pt-BR")}.</Text> : null}
      </Card>;
    })}
    <Button variant="secondary" onPress={() => router.back()}>Voltar</Button>
  </Screen>;
}
