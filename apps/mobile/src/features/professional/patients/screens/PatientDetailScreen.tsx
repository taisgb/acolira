import { PatientPhotoAvatar } from "@/features/patient/profile/components/PatientPhotoAvatar";
import { useProfessionalVisualTheme } from "@/features/professional-space/model/use-professional-visual-theme";
import { ThemePending } from "@/features/professional/patients/components/PatientSubscreen";
import { api } from "@/lib/api";
import type { ProfessionalPatientDetail } from "@/lib/types";
import { useAuth } from "@/providers/auth-provider";
import { Button, Empty, ErrorText, Screen, Skeleton } from "@/shared/ui";
import { colors, radius, spacing } from "@/theme/tokens";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useState, type ComponentProps } from "react";
import { Alert, Modal, Pressable, StyleSheet, Text, View } from "react-native";

type IconName = ComponentProps<typeof Ionicons>["name"];
type Segment = "prepare" | "analytics" | "goals" | "tools";
type Overview = { patient: ProfessionalPatientDetail; photoAvailable: boolean };

function sinceLabel(iso: string) {
  return new Date(iso).toLocaleDateString("pt-BR", { day: "numeric", month: "short", year: "numeric" });
}

function notesLabel(count: number) {
  if (count === 0) return "Nenhuma nota compartilhada no momento";
  return `${count} ${count === 1 ? "nota compartilhada" : "notas compartilhadas"} para revisar`;
}

/** Visão geral: ponto de entrada curto. Dados clínicos ficam nas subtelas dedicadas. */
export default function PatientDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const theme = useProfessionalVisualTheme();
  const [data, setData] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useFocusEffect(useCallback(() => {
    if (!id) { setLoading(false); return; }
    let active = true;
    // Ao trocar de paciente nunca reaproveita o estado anterior.
    setLoading(true); setError(""); setData(null);
    void Promise.all([
      api<ProfessionalPatientDetail>(`/psychologist/patients/${id}/overview`),
      api<string[]>("/psychologist/patients/photo-ids").catch(() => [] as string[]),
    ]).then(([patient, photoIds]) => {
      if (active) setData({ patient, photoAvailable: photoIds.includes(patient.id) });
    }).catch(e => { if (active) setError(e instanceof Error ? e.message : "Paciente indisponível."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id, refresh]));

  const go = (segment: Segment) => {
    if (!id) return;
    router.push({ pathname: `/patients/[id]/${segment}` as never, params: { id } });
  };

  function confirmEnd() {
    if (!data || busy) return;
    setMenuOpen(false);
    Alert.alert("Encerrar vínculo?", "Após o encerramento, seu acesso aos registros, notas e atividades deste paciente será revogado. A conta e os registros do paciente serão preservados.", [
      { text: "Cancelar", style: "cancel" },
      { text: "Encerrar vínculo", style: "destructive", onPress: () => void endRelationship() },
    ]);
  }
  async function endRelationship() {
    if (!data || busy) return;
    setBusy(true); setError("");
    try {
      await api(`/relationships/${data.patient.relationshipId}/end`, { method: "POST" });
      setData(null);
      router.replace("/(psychologist)/(tabs)/patients");
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível encerrar o vínculo."); }
    finally { setBusy(false); }
  }

  if (!theme.ready) return <ThemePending/>;
  const accent = theme.strong, soft = theme.soft;

  const top = <View style={styles.topBar}>
    <Pressable accessibilityRole="button" accessibilityLabel="Voltar para Pacientes" onPress={() => router.back()} style={styles.back}>
      <Ionicons name="chevron-back" size={20} color={accent}/><Text style={[styles.backLabel, { color: accent }]}>Pacientes</Text>
    </Pressable>
    {data ? <Pressable accessibilityRole="button" accessibilityLabel="Mais opções do paciente" hitSlop={8} onPress={() => setMenuOpen(true)} style={styles.more}>
      <Ionicons name="ellipsis-horizontal" size={22} color={colors.text}/>
    </Pressable> : null}
  </View>;

  if (loading) return <Screen>
    {top}
    <View style={styles.identity}><Skeleton width={104} height={104} style={styles.round}/><Skeleton width={200} height={24}/><Skeleton width={150} height={16}/></View>
    <Skeleton height={92}/><Skeleton height={168}/>
  </Screen>;

  if (!data) return <Screen>
    {top}
    {error ? <ErrorText message={error}/> : null}
    <Empty title="Acompanhamento indisponível" description="O vínculo pode ter sido encerrado ou sua conta pode não ter acesso a este paciente."/>
    <Button variant="secondary" onPress={() => setRefresh(v => v + 1)}>Tentar novamente</Button>
  </Screen>;

  const { patient } = data;
  const name = patient.fullName?.trim() || patient.displayName;
  const shortcuts: { segment: Segment; icon: IconName; title: string }[] = [
    { segment: "analytics", icon: "bar-chart-outline", title: "Registros e evolução" },
    { segment: "goals", icon: "locate-outline", title: "Metas" },
    { segment: "tools", icon: "layers-outline", title: "Atividades terapêuticas" },
  ];

  return <Screen>
    {top}
    {error ? <ErrorText message={error}/> : null}
    <View style={styles.identity}>
      <PatientPhotoAvatar displayName={name} path={`/psychologist/patients/${patient.id}/photo`} available={data.photoAvailable} size={104} tint={accent} background={soft} identityKey={user?.id ?? ""}/>
      <Text style={styles.name} accessibilityRole="header">{name}</Text>
      <View style={[styles.status, { backgroundColor: soft }]}><Ionicons name="link-outline" size={14} color={accent}/><Text style={[styles.statusText, { color: accent }]}>Vínculo ativo</Text></View>
      <View style={styles.since}><Ionicons name="calendar-outline" size={15} color={colors.textMuted}/><Text style={styles.sinceText}>Desde {sinceLabel(patient.startedAt)}</Text></View>
    </View>

    <Pressable accessibilityRole="button" accessibilityLabel={`Preparar sessão. ${notesLabel(patient.sharedNotesCount)}`} onPress={() => go("prepare")} style={({ pressed }) => [styles.prepare, { backgroundColor: accent }, pressed && styles.pressed]}>
      <View style={styles.prepareIcon}><Ionicons name="calendar-clear-outline" size={24} color={colors.textOnAction}/></View>
      <View style={styles.flex}><Text style={styles.prepareTitle}>Preparar sessão</Text><Text style={styles.prepareMeta}>{notesLabel(patient.sharedNotesCount)}</Text></View>
      <Ionicons name="chevron-forward" size={20} color={colors.textOnAction}/>
    </Pressable>

    <View style={styles.list}>
      {shortcuts.map((item, index) => <Pressable key={item.segment} accessibilityRole="button" onPress={() => go(item.segment)} style={({ pressed }) => [styles.row, index > 0 && styles.rowDivider, pressed && styles.pressed]}>
        <View style={[styles.rowIcon, { backgroundColor: soft }]}><Ionicons name={item.icon} size={20} color={accent}/></View>
        <Text style={styles.rowTitle}>{item.title}</Text>
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted}/>
      </Pressable>)}
    </View>

    <Modal visible={menuOpen} transparent animationType="slide" onRequestClose={() => setMenuOpen(false)} statusBarTranslucent>
      <View style={styles.sheetRoot}>
        <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="Fechar opções" onPress={() => setMenuOpen(false)}/>
        <View style={styles.sheet} accessibilityViewIsModal>
          <View style={styles.handle}/>
          <Text style={styles.sheetTitle} accessibilityRole="header">Gerenciar vínculo</Text>
          <Text style={styles.sheetHint}>O encerramento interrompe o acesso futuro aos dados deste paciente. Esta ação exige confirmação.</Text>
          <Pressable disabled={busy} accessibilityRole="button" onPress={confirmEnd} style={({ pressed }) => [styles.sheetDanger, pressed && styles.pressed]}>
            <Ionicons name="unlink-outline" size={20} color={colors.danger}/><Text style={styles.sheetDangerText}>{busy ? "Encerrando…" : "Encerrar vínculo"}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => setMenuOpen(false)} style={styles.sheetCancel}><Text style={styles.sheetCancelText}>Cancelar</Text></Pressable>
        </View>
      </View>
    </Modal>
  </Screen>;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  topBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 44 },
  back: { flexDirection: "row", alignItems: "center", gap: 2, minHeight: 44, marginLeft: -4 },
  backLabel: { fontSize: 14, fontWeight: "700" },
  more: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  identity: { alignItems: "center", gap: spacing.sm, paddingVertical: spacing.sm },
  round: { borderRadius: 52 },
  name: { fontSize: 22, lineHeight: 28, fontWeight: "700", color: colors.text, textAlign: "center" },
  status: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 12, paddingVertical: 5, borderRadius: radius.pill },
  statusText: { fontSize: 12, fontWeight: "700" },
  since: { flexDirection: "row", alignItems: "center", gap: 6 },
  sinceText: { fontSize: 13, color: colors.textMuted },
  prepare: { flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: 84, padding: spacing.md, borderRadius: radius.lg },
  prepareIcon: { width: 46, height: 46, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,.16)" },
  prepareTitle: { fontSize: 16, fontWeight: "800", color: colors.textOnAction },
  prepareMeta: { fontSize: 12, lineHeight: 17, color: "rgba(255,255,255,.86)", marginTop: 2 },
  list: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, paddingHorizontal: spacing.md },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: 62 },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  rowIcon: { width: 38, height: 38, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  rowTitle: { flex: 1, fontSize: 15, fontWeight: "700", color: colors.text },
  pressed: { opacity: 0.75 },
  sheetRoot: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(18,31,27,.42)" },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingHorizontal: spacing.lg, paddingTop: 12, paddingBottom: 38, gap: spacing.sm },
  handle: { alignSelf: "center", width: 38, height: 5, borderRadius: 3, backgroundColor: colors.border },
  sheetTitle: { fontSize: 19, fontWeight: "800", color: colors.text },
  sheetHint: { fontSize: 12, lineHeight: 18, color: colors.textMuted },
  sheetDanger: { flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: 52, paddingHorizontal: spacing.md, borderRadius: radius.md, backgroundColor: colors.dangerSoft, marginTop: spacing.xs },
  sheetDangerText: { fontSize: 15, fontWeight: "700", color: colors.danger },
  sheetCancel: { minHeight: 48, alignItems: "center", justifyContent: "center" },
  sheetCancelText: { fontSize: 14, fontWeight: "700", color: colors.textMuted },
});
