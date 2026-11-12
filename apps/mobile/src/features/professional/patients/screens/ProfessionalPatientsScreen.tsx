import { EmotionFace } from "@/features/emotions/components/EmotionFace";
import { emotionLook } from "@/features/emotions/model/emotion-presentation";
import { PatientPhotoAvatar } from "@/features/patient/profile/components/PatientPhotoAvatar";
import { useProfessionalVisualTheme } from "@/features/professional-space/model/use-professional-visual-theme";
import { fetchUnreadStatus, unreadBadgeText, type UnreadStatus } from "@/features/professional/notifications/model/unread";
import { dateTime } from "@/features/professional/model/psychologist";
import { api } from "@/lib/api";
import type { ProfessionalPatientOverview, ProfessionalPatientOverviewRow } from "@/lib/types";
import { useAuth } from "@/providers/auth-provider";
import { Empty, ErrorText, Skeleton, TextButton } from "@/shared/ui";
import { ProfessionalPatientsHeader } from "@/features/professional/components/ProfessionalPatientsHeader";
import { InvitePatientSheet } from "@/features/professional/invitations/components/InvitePatientSheet";
import { colors, radius, spacing } from "@/theme/tokens";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import Svg, { Path } from "react-native-svg";

type Activity = "ALL" | "WITH_RECORDS" | "WITHOUT_RECORDS";
type Sort = "RECENT" | "NAME" | "FREQUENCY";
type Counts = ProfessionalPatientOverview["counts"];
const PAGE_SIZE = 20;
// Mesmo fundo quente da Home e da navegação inferior.
const CREAM = "#F8F6F1";
const activityOptions: { id: Activity; label: string }[] = [
  { id: "ALL", label: "Todos" }, { id: "WITH_RECORDS", label: "Com registros" }, { id: "WITHOUT_RECORDS", label: "Sem registros" },
];
const sortOptions: { id: Sort; label: string }[] = [
  { id: "RECENT", label: "Recentes" }, { id: "NAME", label: "Nome" }, { id: "FREQUENCY", label: "Frequência" },
];

/** Hex + alfa (00–FF) para tons translúcidos derivados do tema autorizado. */
function alpha(hex: string, value: number) {
  return /^#[0-9a-fA-F]{6}$/.test(hex) ? `${hex}${Math.round(value * 255).toString(16).padStart(2, "0")}` : hex;
}


function PatientRow({ patient, available, identityKey, accent, compact, onPress }: { patient: ProfessionalPatientOverviewRow; available: boolean; identityKey: string; accent: string; compact: boolean; onPress: () => void }) {
  const patientName = patient.fullName?.trim() || patient.displayName;
  return <Pressable accessibilityRole="button" accessibilityLabel={`Abrir acompanhamento de ${patientName}`} onPress={onPress} style={({ pressed }) => [styles.patientCard, compact && styles.patientCardCompact, pressed && styles.patientCardPressed]}>
    <View pointerEvents="none" style={styles.cardArt}>
      <Svg accessible={false} width={96} height={46} viewBox="0 0 130 64">
        <Path d="M0 64 C52 58 96 40 130 8 L130 64 Z" fill={accent} fillOpacity={0.035} />
        <Path d="M62 64 C100 56 116 42 130 24 L130 64 Z" fill={accent} fillOpacity={0.025} />
      </Svg>
    </View>
    <PatientPhotoAvatar displayName={patientName} path={`/psychologist/patients/${patient.id}/photo`} available={available} size={compact ? 48 : 54} tint={accent} background={alpha(accent, 0.1)} identityKey={identityKey} />
    <View style={styles.patientCopy}>
      <View style={styles.patientDetails}>
        <Text style={styles.patientName} numberOfLines={2}>{patientName}</Text>
        <View style={styles.metaRow}>
          <Ionicons name="calendar-clear-outline" size={14} color={colors.textMuted} style={styles.metaIcon} />
          {patient.lastRecordedAt ? <View style={styles.metaCopy}>
            <Text style={styles.patientMeta}>Último registro</Text>
            <Text style={styles.patientDate}>{dateTime(patient.lastRecordedAt)}</Text>
          </View> : <Text style={styles.patientMeta}>Sem registros compartilhados</Text>}
        </View>
      </View>
      {patient.topEmotions.length > 0 ? <View style={styles.emotionList}>
        {patient.topEmotions.slice(0, 2).map(emotion => {
          const look = emotionLook(emotion.code);
          return <View key={emotion.code} style={[styles.emotionChip, { backgroundColor: look.background }]}>
            <EmotionFace code={emotion.code} size={22} color={look.foreground} />
            <Text style={[styles.emotionText, { color: look.foreground }]} numberOfLines={1}>{emotion.name}</Text>
          </View>;
        })}
      </View> : null}
    </View>
    <View style={[styles.patientArrow, { backgroundColor: alpha(accent, 0.06) }]}><Ionicons name="chevron-forward" size={20} color={accent} /></View>
  </Pressable>;
}

// Remonta o estado clínico e as fotos ao trocar de conta, sem reaproveitar a lista anterior.
export default function ProfessionalPatientsScreen() {
  const { user } = useAuth();
  return <ProfessionalPatientsContent key={user?.id ?? ""} />;
}

function ProfessionalPatientsContent() {
  const router = useRouter();
  const { action } = useLocalSearchParams<{ action?: string }>();
  const selecting = action === "goal" || action === "tool" || action === "analytics";
  const { user } = useAuth();
  const theme = useProfessionalVisualTheme();
  const { width } = useWindowDimensions();
  const compact = width < 370;
  const [inviteOpen, setInviteOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [activity, setActivity] = useState<Activity>("ALL");
  const [sort, setSort] = useState<Sort>("RECENT");
  const [offset, setOffset] = useState(0);
  const [rows, setRows] = useState<ProfessionalPatientOverviewRow[]>([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState<Counts | null>(null);
  const [menu, setMenu] = useState<"sort" | "activity" | null>(null);
  const [unreadStatus, setUnreadStatus] = useState<UnreadStatus | null>(null);
  // `null` até a primeira resposta: evita trocar iniciais por foto logo após a lista aparecer.
  const [photoIds, setPhotoIds] = useState<Set<string> | null>(null);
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
    setRefresh(v => v + 1);
    void fetchUnreadStatus().then(status => { if (active) setUnreadStatus(status); })
      .catch(() => { if (active) setUnreadStatus(null); });
    void api<string[]>("/psychologist/patients/photo-ids")
      .then(ids => { if (active) setPhotoIds(new Set(ids)); })
      .catch(() => { if (active) setPhotoIds(new Set()); });
    return () => { active = false; };
  }, []));

  useEffect(() => {
    let active = true;
    setLoading(true); setError("");
    if (offset === 0) { setRows([]); setTotal(0); }
    const path = `/psychologist/patients/overview?limit=${PAGE_SIZE}&offset=${offset}&search=${encodeURIComponent(search)}&activity=${activity}&sort=${sort}`;
    void api<ProfessionalPatientOverview>(path).then(result => {
      if (!active) return;
      setRows(previous => offset === 0 ? result.patients : [...previous, ...result.patients]);
      setCounts(result.counts);
      setTotal(result.total);
    }).catch(e => { if (active) setError(e instanceof Error ? e.message : "Não foi possível carregar os pacientes."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [search, activity, sort, offset, refresh]);

  const hasMore = rows.length < total;
  function changeActivity(value: Activity) { setActivity(value); setOffset(0); }
  function changeSort(value: Sort) { setSort(value); setOffset(0); }

  // Sem tema confirmado não há cor a exibir: evita o flash institucional em espaços personalizados.
  if (!theme.ready) return <View style={styles.themePending} />;
  const accent = theme.strong;
  const soft = theme.soft;
  const firstLoad = (loading && offset === 0) || photoIds === null;

  return <ScrollView style={styles.page} contentContainerStyle={styles.pageContent} keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"} showsVerticalScrollIndicator={false}>
    <ProfessionalPatientsHeader title="Pacientes" accent={accent} soft={soft} compact={compact} unread={unreadBadgeText(unreadStatus)} onNotifications={() => router.push("/(psychologist)/notifications")} onInvite={() => setInviteOpen(true)} />
    <View style={[styles.body, compact && styles.bodyCompact]}>
    {selecting ? <View style={[styles.selectionHint, { backgroundColor: soft }]}><Ionicons name="information-circle-outline" size={19} color={accent}/><Text style={[styles.selectionText, { color: accent }]}>{action === "goal" ? "Selecione um paciente para criar ou acompanhar metas." : action === "tool" ? "Selecione um paciente para indicar ou acompanhar atividades." : "Selecione um paciente para consultar a evolução emocional."}</Text><Pressable accessibilityRole="button" accessibilityLabel="Cancelar seleção" onPress={() => router.replace("/(psychologist)/(tabs)/patients")}><Ionicons name="close-circle-outline" color={accent} size={22}/></Pressable></View> : null}
    <View style={styles.searchBox}>
      <Ionicons name="search-outline" color={colors.textMuted} size={20}/>
      <TextInput accessibilityLabel="Buscar paciente pelo nome" placeholder="Buscar paciente" placeholderTextColor={colors.textSubtle} value={query} onChangeText={text => { setQuery(text); setOffset(0); }} autoCorrect={false} returnKeyType="search" selectionColor={accent} style={styles.searchInput}/>
      {query ? <Pressable accessibilityRole="button" accessibilityLabel="Limpar busca" hitSlop={8} onPress={() => { setQuery(""); setSearch(""); setOffset(0); }}><Ionicons name="close-circle" size={20} color={colors.textMuted}/></Pressable> : null}
    </View>
    <View style={[styles.switcher, { backgroundColor: alpha(accent, 0.07) }]}>
      <View style={[styles.switchItem, styles.switchActive, { backgroundColor: accent }]} accessibilityState={{ selected: true }}><Ionicons name="people-outline" size={18} color={colors.surface}/><Text style={styles.switchActiveText}>Pacientes</Text></View>
      <Pressable accessibilityRole="button" onPress={() => router.push("/(psychologist)/(tabs)/invitations")} style={({ pressed }) => [styles.switchItem, pressed && styles.pressed]}><Ionicons name="mail-outline" size={18} color={colors.textMuted}/><Text style={styles.switchText}>Convites</Text></Pressable>
    </View>
    <View style={styles.sortRow}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Ordenar por ${sortOptions.find(option => option.id === sort)?.label}`} accessibilityState={{ expanded: menu === "sort" }} onPress={() => setMenu("sort")} style={({ pressed }) => [styles.sortControl, pressed && styles.pressed]}>
        <Text style={styles.sortLabel}>Ordenar por:</Text>
        <Text style={styles.sortValue}>{sortOptions.find(option => option.id === sort)?.label}</Text>
        <Ionicons name="chevron-down" size={17} color={colors.textMuted} />
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`Filtrar pacientes: ${activityOptions.find(option => option.id === activity)?.label}`} accessibilityState={{ expanded: menu === "activity" }} onPress={() => setMenu("activity")} style={({ pressed }) => [styles.filterControl, { backgroundColor: soft }, pressed && styles.pressed]}>
        <Ionicons name={activity === "ALL" ? "filter-outline" : "filter"} size={20} color={accent} />
      </Pressable>
    </View>
    <Modal visible={menu !== null} transparent animationType="fade" onRequestClose={() => setMenu(null)}>
      <View style={styles.menuBackdrop}>
        <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="Fechar opções" onPress={() => setMenu(null)} />
        <View style={styles.menuCard} accessibilityViewIsModal>
          <View style={styles.menuHeader}>
            <Text accessibilityRole="header" style={styles.menuTitle}>{menu === "sort" ? "Ordenar pacientes" : "Filtrar pacientes"}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Fechar opções" onPress={() => setMenu(null)} style={styles.menuClose}><Ionicons name="close" size={22} color={colors.textMuted} /></Pressable>
          </View>
          {(menu === "sort" ? sortOptions : activityOptions).map(option => {
            const selected = option.id === (menu === "sort" ? sort : activity);
            return <Pressable key={option.id} accessibilityRole="radio" accessibilityState={{ checked: selected }} onPress={() => {
              if (menu === "sort") changeSort(option.id as Sort);
              else changeActivity(option.id as Activity);
              setMenu(null);
            }} style={({ pressed }) => [styles.menuOption, selected && { backgroundColor: soft }, pressed && styles.pressed]}>
              <Text style={[styles.menuOptionText, selected && { color: accent, fontWeight: "800" }]}>{option.label}</Text>
              {selected ? <Ionicons name="checkmark" size={20} color={accent} /> : null}
            </Pressable>;
          })}
        </View>
      </View>
    </Modal>
    {firstLoad && !error ? <View style={styles.list}><Skeleton height={116}/><Skeleton height={116}/><Skeleton height={116}/></View> : null}
    {error ? <View style={styles.error}><ErrorText message={error}/><TextButton onPress={() => setRefresh(v => v + 1)}>Tentar novamente</TextButton></View> : null}
    {!loading && photoIds !== null && !error && rows.length === 0 ? <View style={styles.empty}><Empty title={counts?.all === 0 && !search ? "Nenhum paciente vinculado" : "Nenhum paciente encontrado"} description={counts?.all === 0 && !search ? "Convide um paciente para começar o acompanhamento." : "Tente outro nome ou filtro."}/></View> : null}
    {rows.length > 0 && photoIds !== null ? <View style={styles.list}>{rows.map(patient => <PatientRow key={patient.id} patient={patient} available={photoIds.has(patient.id)} identityKey={user?.id ?? ""} accent={accent} compact={compact} onPress={() => router.push({ pathname: action === "goal" ? "/patients/[id]/goals" : action === "tool" ? "/patients/[id]/tools" : action === "analytics" ? "/patients/[id]/analytics" : "/patients/[id]", params: { id: patient.id } } as never)}/>)}</View> : null}
    {hasMore && !error ? <Pressable accessibilityRole="button" disabled={loading} onPress={() => setOffset(value => value + PAGE_SIZE)} style={[styles.more, { backgroundColor: soft }]}><Text style={[styles.moreText, { color: accent }]}>{loading ? "Carregando…" : "Carregar mais pacientes"}</Text><Ionicons name="chevron-down" color={accent} size={17}/></Pressable> : null}
    </View>
    <InvitePatientSheet visible={inviteOpen} accent={accent} onClose={() => setInviteOpen(false)} onSent={() => { setInviteOpen(false); router.push("/(psychologist)/invitations/manage"); }} />
  </ScrollView>;
}

const cardShadow = { shadowColor: "#15352E", shadowOpacity: 0.06, shadowRadius: 14, shadowOffset: { width: 0, height: 4 }, elevation: 2 } as const;

const styles = StyleSheet.create({
  themePending: { flex: 1, backgroundColor: CREAM },
  page: { flex: 1, backgroundColor: CREAM },
  pageContent: { flexGrow: 1, paddingBottom: spacing.xl + 12 },
  body: { paddingHorizontal: 20, gap: 14 },
  bodyCompact: { paddingHorizontal: 14, gap: 12 },
  selectionHint: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 9, padding: 12, borderRadius: radius.md },
  selectionText: { flex: 1, fontSize: 12, lineHeight: 18 },
  searchBox: { minHeight: 48, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radius.pill, flexDirection: "row", alignItems: "center", paddingHorizontal: 18, gap: spacing.sm, ...cardShadow, shadowOpacity: 0.04 },
  searchInput: { flex: 1, minWidth: 0, fontSize: 15, color: colors.text, paddingVertical: 10 },
  switcher: { flexDirection: "row", borderRadius: radius.pill },
  switchItem: { minHeight: 44, flex: 1, paddingVertical: 10, paddingHorizontal: 8, borderRadius: radius.pill, justifyContent: "center", alignItems: "center", flexDirection: "row", gap: 8 },
  switchActive: { ...cardShadow, shadowOpacity: 0.05, shadowRadius: 8 },
  switchText: { flexShrink: 1, color: colors.textMuted, fontSize: 14, fontWeight: "600" },
  switchActiveText: { flexShrink: 1, color: colors.surface, fontSize: 14, fontWeight: "800" },
  sortRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  sortControl: { flexShrink: 1, minHeight: 44, flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 5, paddingVertical: 8 },
  sortLabel: { color: colors.textMuted, fontSize: 13 },
  sortValue: { color: colors.text, fontSize: 13, fontWeight: "700" },
  filterControl: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", ...cardShadow },
  menuBackdrop: { flex: 1, justifyContent: "center", padding: 24, backgroundColor: "rgba(29,42,39,0.22)" },
  menuCard: { width: "100%", maxWidth: 400, alignSelf: "center", padding: 16, borderRadius: radius.lg, backgroundColor: colors.surface, gap: 6, ...cardShadow },
  menuHeader: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 6 },
  menuTitle: { flex: 1, color: colors.text, fontSize: 18, fontWeight: "700" },
  menuClose: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  menuOption: { minHeight: 48, padding: 12, borderRadius: radius.sm, flexDirection: "row", alignItems: "center", gap: 8 },
  menuOptionText: { flex: 1, color: colors.textMuted, fontSize: 15 },
  list: { gap: 12 },
  patientCard: { minHeight: 120, flexDirection: "row", alignItems: "flex-start", padding: 16, borderRadius: 22, backgroundColor: colors.surface, borderWidth: 1, borderColor: "#ECEDE8", gap: 12, ...cardShadow, shadowOpacity: 0.045, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 1 },
  patientCardCompact: { minHeight: 112, padding: 14, gap: 10 },
  patientCardPressed: { opacity: 0.88, backgroundColor: "#FAFBF9" },
  cardArt: { position: "absolute", right: 0, bottom: 0, width: 96, height: 46, borderBottomRightRadius: 21, overflow: "hidden" },
  patientCopy: { flex: 1, minWidth: 0, gap: 10 },
  patientDetails: { minWidth: 0, gap: 6 },
  patientName: { color: colors.text, fontSize: 17, lineHeight: 22, fontWeight: "700", letterSpacing: -0.2 },
  metaRow: { flexDirection: "row", alignItems: "flex-start", gap: 6 },
  metaIcon: { marginTop: 1 },
  metaCopy: { flex: 1, minWidth: 0, gap: 1 },
  patientMeta: { flexShrink: 1, color: colors.textMuted, fontSize: 11, lineHeight: 16 },
  patientDate: { color: colors.textMuted, fontSize: 12, lineHeight: 17, fontWeight: "500", fontVariant: ["tabular-nums"] },
  patientArrow: { width: 28, height: 28, borderRadius: 14, alignSelf: "center", alignItems: "center", justifyContent: "center" },
  emotionList: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  emotionChip: { minHeight: 30, flexDirection: "row", alignItems: "center", gap: 5, borderRadius: radius.pill, paddingLeft: 6, paddingRight: 10, paddingVertical: 4, maxWidth: "100%" },
  emotionText: { flexShrink: 1, fontSize: 12, lineHeight: 17, fontWeight: "600" },
  more: { minHeight: 46, borderRadius: radius.pill, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm },
  moreText: { fontSize: 13, fontWeight: "700" },
  empty: { paddingVertical: spacing.sm },
  error: { gap: spacing.xs },
  pressed: { opacity: 0.78 },
});
