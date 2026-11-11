import { PatientPhotoAvatar } from "@/features/patient/profile/components/PatientPhotoAvatar";
import { dateTime } from "@/features/professional/model/psychologist";
import { api } from "@/lib/api";
import type { ProfessionalPatientOverview, ProfessionalPatientOverviewRow } from "@/lib/types";
import { useAuth } from "@/providers/auth-provider";
import { Empty, ErrorText, Screen, Skeleton, Subtitle, TextButton, Title } from "@/shared/ui";
import { colors, radius, spacing } from "@/theme/tokens";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

const PAGE_SIZE = 20;

export default function ProfessionalSessionsScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const [patients, setPatients] = useState<ProfessionalPatientOverviewRow[]>([]);
  const [photoIds, setPhotoIds] = useState<Set<string>>(new Set());
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), 300);
    return () => clearTimeout(timer);
  }, [query]);
  useFocusEffect(useCallback(() => {
    let active = true;
    setOffset(0);
    setRefresh(value => value + 1);
    void api<string[]>("/psychologist/patients/photo-ids").then(ids => { if (active) setPhotoIds(new Set(ids)); }).catch(() => {});
    return () => { active = false; };
  }, []));
  useEffect(() => {
    let active = true;
    setLoading(true); setError("");
    if (offset === 0) { setPatients([]); setTotal(0); }
    void api<ProfessionalPatientOverview>(`/psychologist/patients/overview?limit=${PAGE_SIZE}&offset=${offset}&search=${encodeURIComponent(search)}&sort=RECENT&activity=ALL`)
      .then(response => {
        if (!active) return;
        setPatients(previous => offset ? [...previous, ...response.patients] : response.patients);
        setTotal(response.total);
      }).catch(e => { if (active) setError(e instanceof Error ? e.message : "Não foi possível consultar seus pacientes."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [offset, search, refresh]);

  return <Screen>
    <View style={styles.heading}>
      <View style={styles.headingIcon}><Ionicons name="document-text-outline" size={24} color={colors.primary}/></View>
      <View style={styles.headingText}><Text style={styles.eyebrow}>ACOMPANHAMENTO</Text><Title>Notas compartilhadas</Title><Subtitle>Consulte as notas e reflexões que os pacientes compartilharam para a próxima sessão.</Subtitle></View>
    </View>
    <View style={styles.search}>
      <Ionicons name="search-outline" size={20} color={colors.textMuted}/>
      <TextInput accessibilityLabel="Buscar paciente para consultar notas" placeholder="Buscar paciente" placeholderTextColor={colors.textSubtle} value={query} onChangeText={value => { setQuery(value); setOffset(0); }} style={styles.searchInput}/>
      {query ? <Pressable accessibilityRole="button" accessibilityLabel="Limpar busca" onPress={() => { setQuery(""); setOffset(0); }}><Ionicons name="close-circle" size={19} color={colors.textMuted}/></Pressable> : null}
    </View>
    <View style={styles.sectionHeading}><Text style={styles.sectionTitle}>Selecione um paciente</Text><Text style={styles.count}>{total} {total === 1 ? "paciente" : "pacientes"}</Text></View>
    {loading && offset === 0 ? <View style={styles.list}><Skeleton height={85}/><Skeleton height={85}/><Skeleton height={85}/></View> : null}
    {error ? <View style={styles.error}><ErrorText message={error}/><TextButton onPress={() => setRefresh(value => value + 1)}>Tentar novamente</TextButton></View> : null}
    {!loading && !error && patients.length === 0 ? <Empty title={query ? "Nenhum paciente encontrado" : "Nenhum paciente vinculado"} description={query ? "Tente buscar outro nome." : "Os pacientes autorizados aparecerão nesta lista."}/> : null}
    {patients.length > 0 ? <View style={styles.list}>{patients.map(patient => <Pressable key={patient.id} accessibilityRole="button" onPress={() => router.push({ pathname: "/patients/[id]/session-items", params: { id: patient.id } })} style={({pressed}) => [styles.row, pressed && styles.pressed]}>
      <PatientPhotoAvatar displayName={patient.displayName} size={48} path={`/psychologist/patients/${patient.id}/photo`} available={photoIds.has(patient.id)} identityKey={user?.id ?? ""}/>
      <View style={styles.copy}><Text style={styles.name}>{patient.displayName}</Text><Text style={styles.meta}>{patient.lastRecordedAt ? `Último registro: ${dateTime(patient.lastRecordedAt)}` : "Sem registro compartilhado"}</Text><Text style={styles.countRecords}>{patient.recordsThisWeek} {patient.recordsThisWeek === 1 ? "registro" : "registros"} nos últimos 7 dias</Text></View>
      <View style={styles.arrow}><Ionicons name="arrow-forward" size={19} color={colors.primary}/></View>
    </Pressable>)}</View> : null}
    {patients.length < total && !error ? <Pressable accessibilityRole="button" disabled={loading} onPress={() => setOffset(current => current + PAGE_SIZE)} style={styles.more}><Text style={styles.moreText}>{loading ? "Carregando…" : "Carregar mais"}</Text><Ionicons name="chevron-down" size={17} color={colors.primary}/></Pressable> : null}
    <Text style={styles.info}>A preparação apresenta registros e indicadores descritivos, sem acesso a anotações pessoais privadas e sem produzir interpretações clínicas automáticas.</Text>
  </Screen>;
}

const styles = StyleSheet.create({
  heading: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm }, headingIcon: { width: 50, height: 50, borderRadius: 17, justifyContent: "center", alignItems: "center", backgroundColor: colors.primaryFaint }, headingText: { flex: 1, gap: 4 }, eyebrow: { color: colors.primary, fontSize: 10, fontWeight: "800", letterSpacing: 1.3 },
  search: { minHeight: 50, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.md }, searchInput: { flex: 1, fontSize: 15, color: colors.text, paddingVertical: 10 },
  sectionHeading: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: spacing.sm }, sectionTitle: { color: colors.text, fontSize: 17, fontWeight: "700" }, count: { color: colors.textMuted, fontSize: 12 }, list: { gap: spacing.sm },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: 91, padding: spacing.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md }, copy: { flex: 1, gap: 3 }, name: { color: colors.text, fontSize: 15, fontWeight: "700" }, meta: { color: colors.textMuted, fontSize: 11, lineHeight: 15 }, countRecords: { color: colors.primary, fontSize: 11, fontWeight: "600" }, arrow: { width: 35, height: 35, justifyContent: "center", alignItems: "center", borderRadius: 18, backgroundColor: colors.primaryFaint },
  more: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: spacing.sm, minHeight: 46, borderRadius: radius.md, backgroundColor: colors.primaryFaint }, moreText: { color: colors.primary, fontSize: 13, fontWeight: "700" }, info: { fontSize: 11, lineHeight: 17, color: colors.textSubtle }, error: { gap: 5 }, pressed: { opacity: 0.7 },
});
