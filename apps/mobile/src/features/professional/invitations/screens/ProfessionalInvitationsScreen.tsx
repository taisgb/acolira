import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { api } from "@/lib/api";
import type { Invitation } from "@/lib/types";
import { useAuth } from "@/providers/auth-provider";
import { useProfessionalVisualTheme } from "@/features/professional-space/model/use-professional-visual-theme";
import { ProfessionalPatientsHeader } from "@/features/professional/components/ProfessionalPatientsHeader";
import { fetchUnreadStatus, unreadBadgeText, type UnreadStatus } from "@/features/professional/notifications/model/unread";
import { Empty, ErrorText, Skeleton, TextButton } from "@/shared/ui";
import { colors, radius, spacing } from "@/theme/tokens";
import { InvitePatientSheet } from "../components/InvitePatientSheet";
import { invitationError, type InvitationForm } from "../model/invitation-form";

const CREAM = "#F8F6F1", PAGE_SIZE = 20;
type Status = "ALL" | Invitation["status"];
type Sort = "RECENT" | "OLDEST";
const statuses: { id: Status; label: string }[] = [
  { id: "ALL", label: "Todos os status" }, { id: "PENDING", label: "Pendente" }, { id: "ACCEPTED", label: "Aceito" }, { id: "EXPIRED", label: "Expirado" }, { id: "CANCELED", label: "Cancelado" },
];
const sorts: { id: Sort; label: string }[] = [{ id: "RECENT", label: "Recentes" }, { id: "OLDEST", label: "Mais antigos" }];
const statusColors = {
  PENDING: { backgroundColor: "#F7F0DD", color: colors.warning },
  ACCEPTED: { backgroundColor: "#E8F2EB", color: colors.positive },
  EXPIRED: { backgroundColor: "#F5EDE8", color: "#875B48" },
  CANCELED: { backgroundColor: "#EEF0EE", color: colors.textMuted },
};
const statusLabel = (status: Invitation["status"]) => statuses.find(option => option.id === status)?.label ?? status;

export default function ProfessionalInvitationsScreen() {
  const { user } = useAuth();
  return <InvitationsContent key={user?.id ?? ""} />;
}

function InvitationsContent() {
  const router = useRouter(), theme = useProfessionalVisualTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const compact = width < 370;
  const [items, setItems] = useState<Invitation[]>([]);
  const [query, setQuery] = useState(""), [search, setSearch] = useState("");
  const [sort, setSort] = useState<Sort>("RECENT"), [status, setStatus] = useState<Status>("ALL");
  const [offset, setOffset] = useState(0), [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState("");
  const [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [unread, setUnread] = useState<UnreadStatus | null>(null);
  const [menu, setMenu] = useState<"sort" | "status" | null>(null);
  const [compose, setCompose] = useState(false), [initial, setInitial] = useState<Partial<InvitationForm>>({});
  const actionPending = useRef(false), mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { const timer = setTimeout(() => setSearch(query.trim().toLowerCase()), 300); return () => clearTimeout(timer); }, [query]);

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true); setError(""); setItems([]);
    void api<Invitation[]>(`/invitations?limit=${PAGE_SIZE}&offset=${offset}&search=${encodeURIComponent(search)}&sort=${sort}&status=${status}`)
      .then(rows => { if (active) setItems(rows); })
      .catch(reason => { if (active) { setItems([]); setError(invitationError(reason)); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [offset, search, sort, status, reload]));
  useFocusEffect(useCallback(() => {
    let active = true;
    void fetchUnreadStatus().then(value => { if (active) setUnread(value); }).catch(() => { if (active) setUnread(null); });
    return () => { active = false; };
  }, []));

  function openInvite(item?: Invitation) {
    const [firstName = "", ...surname] = item?.recipientName?.trim().split(/\s+/) ?? [];
    setInitial(item ? { firstName, lastName: surname.join(" "), email: item.email } : {});
    setCompose(true);
  }
  function sent() {
    setCompose(false); setNotice("Convite criado e encaminhado para envio por e-mail.");
    setQuery(""); setSearch(""); setStatus("ALL"); setSort("RECENT"); setOffset(0); setReload(value => value + 1);
  }
  async function cancel(id: string) {
    if (actionPending.current) return;
    actionPending.current = true; setBusy(id); setError(""); setNotice("");
    try {
      await api<void>(`/invitations/${id}`, { method: "DELETE" });
      if (mounted.current) { setNotice("Convite cancelado."); setReload(value => value + 1); }
    } catch (reason) { if (mounted.current) setError(invitationError(reason)); }
    finally { actionPending.current = false; if (mounted.current) setBusy(""); }
  }
  function action(item: Invitation) {
    if (item.patientId) router.push({ pathname: "/patients/[id]", params: { id: item.patientId } });
    else if (item.status === "PENDING") Alert.alert("Cancelar convite?", `O convite para ${item.email} deixará de poder ser aceito.`, [
      { text: "Voltar", style: "cancel" }, { text: "Cancelar convite", style: "destructive", onPress: () => void cancel(item.id) },
    ]);
    else openInvite(item);
  }
  if (!theme.ready) return <View style={styles.pending} />;
  const accent = theme.strong, soft = theme.soft;

  return <View style={styles.page}>
    <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: Math.max(insets.bottom + 16, 32) }}>
      <ProfessionalPatientsHeader title="Convites" accent={accent} soft={soft} compact={compact} unread={unreadBadgeText(unread)} onNotifications={() => router.push("/(psychologist)/notifications")} onInvite={() => openInvite()} />
      <View style={[styles.body, compact && styles.bodyCompact]}>
        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={20} color={colors.textMuted} />
          <TextInput accessibilityLabel="Buscar convite por nome ou e-mail" value={query} onChangeText={value => { setQuery(value); setOffset(0); }} placeholder="Buscar por nome ou e-mail" placeholderTextColor={colors.textSubtle} autoCapitalize="none" autoCorrect={false} returnKeyType="search" selectionColor={accent} style={styles.searchInput} />
          {query ? <Pressable accessibilityRole="button" accessibilityLabel="Limpar busca" hitSlop={8} onPress={() => { setQuery(""); setSearch(""); setOffset(0); }}><Ionicons name="close-circle" size={20} color={colors.textMuted} /></Pressable> : null}
        </View>
        <View style={[styles.switcher, { backgroundColor: soft }]}>
          <Pressable accessibilityRole="button" onPress={() => router.replace("/(psychologist)/(tabs)/patients")} style={({ pressed }) => [styles.switchItem, pressed && styles.pressed]}><Ionicons name="people-outline" size={18} color={colors.textMuted} /><Text style={styles.switchText}>Pacientes</Text></Pressable>
          <View accessibilityState={{ selected: true }} style={[styles.switchItem, { backgroundColor: accent }]}><Ionicons name="mail-outline" size={18} color={colors.surface} /><Text style={[styles.switchText, styles.switchActiveText]}>Convites</Text></View>
        </View>
        <View style={styles.toolbar}>
          <Pressable accessibilityRole="button" accessibilityLabel={`Ordenar por ${sorts.find(option => option.id === sort)?.label}`} accessibilityState={{ expanded: menu === "sort" }} onPress={() => setMenu("sort")} style={styles.sortControl}>
            <Text style={styles.sortLabel}>Ordenar por:</Text><Text style={styles.sortValue}>{sorts.find(option => option.id === sort)?.label}</Text><Ionicons name="chevron-down" size={17} color={colors.textMuted} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={`Filtrar convites: ${statuses.find(option => option.id === status)?.label}`} accessibilityState={{ expanded: menu === "status" }} onPress={() => setMenu("status")} style={[styles.filter, { backgroundColor: soft }]}><Ionicons name={status === "ALL" ? "filter-outline" : "filter"} size={20} color={accent} /></Pressable>
        </View>
        {notice ? <Text accessibilityLiveRegion="polite" style={[styles.notice, { backgroundColor: soft, color: accent }]}>{notice}</Text> : null}
        {error ? <View style={styles.feedback}><ErrorText message={error} /><TextButton onPress={() => setReload(value => value + 1)}>Tentar novamente</TextButton></View> : null}
        {loading ? <View style={styles.list}><Skeleton height={112} /><Skeleton height={112} /><Skeleton height={112} /></View> : !error && !items.length ? <Empty title={search || status !== "ALL" || offset ? "Nenhum convite encontrado" : "Nenhum convite enviado"} description={search || status !== "ALL" || offset ? "Tente outro nome, e-mail ou status." : "Convide um paciente para começar o acompanhamento."} /> : null}
        {!loading && items.length ? <View style={styles.list}>{items.map(item => {
          const tone = statusColors[item.status];
          const initials = item.recipientName?.trim().split(/\s+/).slice(0, 2).map(part => Array.from(part)[0] ?? "").join("").toLocaleUpperCase("pt-BR");
          const actionLabel = item.patientId ? "Ver paciente" : item.status === "PENDING" ? "Cancelar convite" : "Novo convite";
          return <View key={item.id} style={styles.card}>
            <View style={[styles.avatar, { backgroundColor: soft }]} importantForAccessibility="no">{initials ? <Text style={[styles.initials, { color: accent }]}>{initials}</Text> : <Ionicons name="mail-outline" size={20} color={accent} />}</View>
            <View style={styles.copy}>
              <Text style={styles.name} numberOfLines={2}>{item.recipientName || "Nome não informado"}</Text>
              <Text style={styles.email} numberOfLines={2} selectable>{item.email}</Text>
              <View style={styles.metadata}>
                <View style={[styles.status, { backgroundColor: tone.backgroundColor }]}><Text style={[styles.statusText, { color: tone.color }]}>{statusLabel(item.status)}</Text></View>
                <Text style={styles.date}>Enviado em {new Date(item.createdAt).toLocaleDateString("pt-BR")}</Text>
              </View>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={`${actionLabel}: ${item.recipientName || item.email}`} disabled={Boolean(busy)} onPress={() => action(item)} style={({ pressed }) => [styles.cardAction, pressed && styles.pressed, Boolean(busy) && styles.disabled]}>
              <Ionicons name={item.patientId ? "chevron-forward" : item.status === "PENDING" ? "close" : "mail-outline"} size={20} color={item.status === "PENDING" && !item.patientId ? colors.textMuted : accent} />
              <Text style={[styles.actionText, { color: accent }]}>{busy === item.id ? "Aguarde…" : item.patientId ? "Ver paciente" : item.status === "PENDING" ? "Cancelar" : "Novo convite"}</Text>
            </Pressable>
          </View>;
        })}</View> : null}
        <View style={styles.pagination}>
          <TextButton disabled={loading || offset === 0} onPress={() => setOffset(value => Math.max(0, value - PAGE_SIZE))}>Anterior</TextButton>
          <Text style={styles.date}>Página {Math.floor(offset / PAGE_SIZE) + 1}</Text>
          <TextButton disabled={loading || items.length < PAGE_SIZE} onPress={() => setOffset(value => value + PAGE_SIZE)}>Próxima</TextButton>
        </View>
      </View>
    </ScrollView>
    <InvitePatientSheet visible={compose} accent={accent} initial={initial} onClose={() => setCompose(false)} onSent={sent} />
    <Modal visible={menu !== null} transparent animationType="fade" onRequestClose={() => setMenu(null)}>
      <View style={styles.menuBackdrop}>
        <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="Fechar opções" onPress={() => setMenu(null)} />
        <View style={styles.menu} accessibilityViewIsModal>
          <View style={styles.menuHeading}><Text accessibilityRole="header" style={styles.menuTitle}>{menu === "sort" ? "Ordenar convites" : "Filtrar por status"}</Text><Pressable accessibilityRole="button" accessibilityLabel="Fechar opções" onPress={() => setMenu(null)} style={styles.filter}><Ionicons name="close" size={22} color={colors.textMuted} /></Pressable></View>
          {(menu === "sort" ? sorts : statuses).map(option => {
            const selected = option.id === (menu === "sort" ? sort : status);
            return <Pressable key={option.id} accessibilityRole="radio" accessibilityState={{ checked: selected }} onPress={() => { if (menu === "sort") setSort(option.id as Sort); else setStatus(option.id as Status); setOffset(0); setMenu(null); }} style={[styles.menuOption, selected && { backgroundColor: soft }]}><Text style={[styles.menuText, selected && { color: accent, fontWeight: "700" }]}>{option.label}</Text>{selected ? <Ionicons name="checkmark" size={20} color={accent} /> : null}</Pressable>;
          })}
        </View>
      </View>
    </Modal>
  </View>;
}

const shadow = { shadowColor: "#15352E", shadowOpacity: 0.045, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 1 } as const;
const styles = StyleSheet.create({
  pending: { flex: 1, backgroundColor: CREAM }, page: { flex: 1, backgroundColor: CREAM },
  body: { paddingHorizontal: 20, gap: 14 }, bodyCompact: { paddingHorizontal: 14, gap: 12 },
  searchBox: { minHeight: 48, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radius.pill, flexDirection: "row", alignItems: "center", paddingHorizontal: 18, gap: spacing.sm, ...shadow },
  searchInput: { flex: 1, minWidth: 0, fontSize: 15, color: colors.text, paddingVertical: 10 },
  switcher: { flexDirection: "row", borderRadius: radius.pill }, switchItem: { flex: 1, minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, padding: 10, borderRadius: radius.pill }, switchText: { flexShrink: 1, color: colors.textMuted, fontSize: 14, fontWeight: "600" }, switchActiveText: { color: colors.surface, fontWeight: "800" },
  toolbar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }, sortControl: { flexShrink: 1, minHeight: 44, flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 5, paddingVertical: 8 }, sortLabel: { color: colors.textMuted, fontSize: 13 }, sortValue: { color: colors.text, fontSize: 13, fontWeight: "700" }, filter: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  list: { gap: 12 }, card: { flexDirection: "row", alignItems: "flex-start", gap: 10, padding: 14, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: "#ECEDE8", ...shadow }, avatar: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" }, initials: { fontSize: 13, fontWeight: "700" }, copy: { flex: 1, minWidth: 0, gap: 4 }, name: { color: colors.text, fontSize: 16, lineHeight: 21, fontWeight: "700", letterSpacing: -0.2 }, email: { color: colors.textMuted, fontSize: 12, lineHeight: 17 }, metadata: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6, paddingTop: 4 }, status: { borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 4 }, statusText: { fontSize: 11, lineHeight: 15, fontWeight: "600" }, date: { color: colors.textMuted, fontSize: 11, lineHeight: 16 }, cardAction: { width: 50, minHeight: 44, alignSelf: "center", alignItems: "center", justifyContent: "center", gap: 3 }, actionText: { fontSize: 10, lineHeight: 14, textAlign: "center" },
  notice: { padding: 12, borderRadius: radius.md, fontSize: 13, lineHeight: 19 }, feedback: { gap: 8 }, pagination: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  menuBackdrop: { flex: 1, justifyContent: "center", padding: 24, backgroundColor: "rgba(29,42,39,0.22)" }, menu: { width: "100%", maxWidth: 400, alignSelf: "center", borderRadius: radius.lg, backgroundColor: colors.surface, padding: 16, gap: 6 }, menuHeading: { flexDirection: "row", alignItems: "center", gap: 8 }, menuTitle: { flex: 1, color: colors.text, fontSize: 18, fontWeight: "700" }, menuOption: { minHeight: 48, padding: 12, borderRadius: radius.sm, flexDirection: "row", alignItems: "center", gap: 8 }, menuText: { flex: 1, color: colors.textMuted, fontSize: 15 },
  pressed: { opacity: 0.78 }, disabled: { opacity: 0.45 },
});
