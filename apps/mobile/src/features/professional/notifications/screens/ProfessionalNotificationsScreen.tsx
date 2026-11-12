import { PatientPhotoAvatar } from "@/features/patient/profile/components/PatientPhotoAvatar";
import {
  activityDescription,
  allRecentActivities,
  formatActivityDate,
  type ProfessionalActivity,
} from "@/features/professional/dashboard/model/activity";
import {
  fetchUnreadStatus,
  fetchSessionUpdates,
  unreadBadgeText,
  type ProfessionalNotice,
  type ProfessionalNoticePage,
  type UnreadStatus,
  type SessionUpdate,
  type SessionUpdatePage,
  type EmotionUpdate,
  type EmotionUpdatePage,
} from "@/features/professional/notifications/model/unread";
import { useProfessionalVisualTheme } from "@/features/professional-space/model/use-professional-visual-theme";
import { api } from "@/lib/api";
import type { ProfessionalDashboard } from "@/lib/types";
import { useAuth } from "@/providers/auth-provider";
import { Empty, ErrorText, Skeleton, TextButton } from "@/shared/ui";
import { colors } from "@/theme/tokens";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useMemo, useRef, useState, type ComponentProps } from "react";
import {
  AccessibilityInfo,
  Animated,
  Pressable,
  ScrollView,
  SectionList,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type Icon = ComponentProps<typeof Ionicons>["name"];
type Filter = "ALL" | "NOTE" | "EMOTION" | "GOAL" | "ACTIVITY";
type FeedItem =
  | { id: string; kind: "NOTE" | "EMOTION"; when: string; activity: ProfessionalActivity; emotionUpdate?: EmotionUpdate; sessionUpdate?: SessionUpdate; notice?: never }
  | { id: string; kind: "GOAL" | "ACTIVITY" | "ACCOUNT"; when: string; notice: ProfessionalNotice; activity?: never; emotionUpdate?: never; sessionUpdate?: never };
type FeedSection = { title: string; data: FeedItem[] };

const CREAM = "#F8F6F1";
const WHITE = "#FFFCF9";
const INK = "#213530";
const MUTED = "#63736C";
const RED = "#CF3B49";
const FILTERS: { value: Filter; label: string; icon: Icon }[] = [
  { value: "ALL", label: "Todas", icon: "grid-outline" },
  { value: "NOTE", label: "Notas", icon: "document-text-outline" },
  { value: "EMOTION", label: "Emoções", icon: "happy-outline" },
  { value: "GOAL", label: "Metas", icon: "locate-outline" },
  { value: "ACTIVITY", label: "Atividades", icon: "layers-outline" },
];

function noticeKind(kind: ProfessionalNotice["kind"]): FeedItem["kind"] {
  if (kind === "GOAL_CHECKIN") return "GOAL";
  if (kind === "ACTIVITY_COMPLETED") return "ACTIVITY";
  return "ACCOUNT";
}

function noticeTitle(kind: ProfessionalNotice["kind"]): string {
  if (kind === "LINK_ACCEPTED") return "Convite aceito";
  if (kind === "ACTIVITY_COMPLETED") return "Atividade concluída";
  return "Check-in de meta";
}

function eventIcon(item: FeedItem): { name: Icon; color: string; background: string } {
  if (item.kind === "NOTE") return {
    name: item.activity?.kind === "NOTE" && item.activity.type === "AUDIO" ? "mic-outline" : "document-text-outline",
    color: "#A26735", background: "#F9EBE1",
  };
  if (item.kind === "EMOTION") return { name: "happy-outline", color: "#397A58", background: "#E6F1E8" };
  if (item.kind === "GOAL") return { name: "locate-outline", color: "#376B59", background: "#E7F0E9" };
  if (item.kind === "ACTIVITY") return { name: "layers-outline", color: "#516F98", background: "#E9EDF6" };
  return { name: "mail-outline", color: "#A26735", background: "#F9EBE1" };
}

function dayLabel(value: string, now: Date, yesterday: Date): string {
  const date = new Date(value);
  if (date.toDateString() === now.toDateString()) return "Hoje";
  if (date.toDateString() === yesterday.toDateString()) return "Ontem";
  return date.toLocaleDateString("pt-BR", { day: "numeric", month: "long" });
}

function buildSections(activities: ProfessionalActivity[], notices: ProfessionalNotice[], emotions: EmotionUpdate[], sessions: SessionUpdate[], filter: Filter): FeedSection[] {
  const sessionByItem = new Map(sessions.map(item => [item.itemId,item]));
  const emotionByRecord = new Map(emotions.map((item) => [item.recordId, item]));
  const recentRecordIds = new Set(activities.filter(a => a.kind === "EMOTION").map(a => a.id));
  const fromActivities: FeedItem[] = activities.map((activity) => ({
    id: `activity:${activity.kind}:${activity.id}`,
    kind: activity.kind,
    when: activity.kind === "EMOTION" ? (emotionByRecord.get(activity.id)?.createdAt ?? activity.when) : activity.when,
    activity,
    sessionUpdate: activity.kind === "NOTE" ? sessionByItem.get(activity.id) : undefined,
    emotionUpdate: activity.kind === "EMOTION" ? emotionByRecord.get(activity.id) : undefined,
  }));
  // Dashboard has a small recent window. Include other emotion events from the paged API.
  const fromEmotions: FeedItem[] = emotions.filter(item => !recentRecordIds.has(item.recordId)).map(item => ({
    id: `activity:EMOTION:${item.recordId}`,
    kind: "EMOTION", when: item.createdAt, emotionUpdate: item,
    activity: {kind:"EMOTION", id:item.recordId, patientId:item.patientId, name:item.patientName,
      when:item.createdAt, emotion:item.emotionName, noteCount:0, emotionCount:1},
  }));
  const recentNoteIds = new Set(activities.filter(a=>a.kind==="NOTE").map(a=>a.id));
  const fromSessions: FeedItem[] = sessions.filter(item=>!recentNoteIds.has(item.itemId)).map(item=>({
    id:`activity:NOTE:${item.itemId}`,kind:"NOTE",when:item.createdAt,sessionUpdate:item,
    activity:{kind:"NOTE",id:item.itemId,patientId:item.patientId,name:item.patientName,when:item.createdAt,type:item.type,noteCount:1,emotionCount:0}
  }));
  const fromNotices: FeedItem[] = notices.map((notice) => ({
    id: `notice:${notice.id}`,
    kind: noticeKind(notice.kind) as "GOAL" | "ACTIVITY" | "ACCOUNT",
    when: notice.createdAt,
    notice,
  }));

  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const sections = new Map<string, FeedItem[]>();
  const sorted = [...fromActivities, ...fromEmotions, ...fromSessions, ...fromNotices]
    .filter((item) => filter === "ALL" || item.kind === filter)
    .filter((item) => Number.isFinite(Date.parse(item.when)))
    .sort((a, b) => Date.parse(b.when) - Date.parse(a.when) || a.id.localeCompare(b.id));

  for (const item of sorted) {
    const label = dayLabel(item.when, today, yesterday);
    const list = sections.get(label) ?? [];
    list.push(item);
    sections.set(label, list);
  }
  return [...sections.entries()].map(([title, data]) => ({ title, data }));
}

/** Emoções novas possuem recibos persistidos; notas permanecem fora desta alteração. */
export default function ProfessionalNotificationsScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const theme = useProfessionalVisualTheme();
  const [activities, setActivities] = useState<ProfessionalActivity[]>([]);
  const [notices, setNotices] = useState<ProfessionalNotice[]>([]);
  const [emotionUpdates, setEmotionUpdates] = useState<EmotionUpdate[]>([]);
  const [nextEmotion, setNextEmotion] = useState<EmotionUpdatePage["next"]>(null);
  const [next, setNext] = useState<ProfessionalNoticePage["next"]>(null);
  const [photoIds, setPhotoIds] = useState<Set<string>>(new Set());
  const [sessionUpdates,setSessionUpdates]=useState<SessionUpdate[]>([]);
  const [nextSession,setNextSession]=useState<SessionUpdatePage["next"]>(null);
  const [unreadStatus, setUnreadStatus] = useState<UnreadStatus | null>(null);
  const [filter, setFilter] = useState<Filter>("ALL");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [fetchingMore, setFetchingMore] = useState(false);
  const [readingId, setReadingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [sessionsUnavailable, setSessionsUnavailable] = useState(false);
  const [noticesUnavailable, setNoticesUnavailable] = useState(false);
  const [reload, setReload] = useState(0);
  const loaded = useRef(false);
  const fade = useRef(new Animated.Value(1)).current;
  const reduceMotion = useRef(true);

  useFocusEffect(useCallback(() => {
    let active = true;
    if (!loaded.current) setLoading(true);
    setError("");
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      reduceMotion.current = enabled;
    }).catch(() => { reduceMotion.current = true; });

    void Promise.all([
      api<ProfessionalDashboard>("/psychologist/dashboard"),
      api<ProfessionalNoticePage>("/me/notifications").catch(() => null),
      api<EmotionUpdatePage>("/me/emotional-updates"),
      api<string[]>("/psychologist/patients/photo-ids").catch(() => []),
      fetchSessionUpdates(),
      fetchUnreadStatus().catch(() => null),
    ]).then(([dashboard, page, emotionPage, ids, sessionPage, unread]) => {
      if (!active) return;
      setActivities(allRecentActivities(dashboard));
      setNotices(page?.items ?? []);
      setSessionUpdates(sessionPage?.items ?? []);setNextSession(sessionPage?.next ?? null);
      setSessionsUnavailable(sessionPage === null);
      setEmotionUpdates(emotionPage.items);
      setNextEmotion(emotionPage.next);
      setNext(page?.next ?? null);
      setNoticesUnavailable(page === null);
      setPhotoIds(new Set(ids));
      setUnreadStatus(unread);
    }).catch(() => {
      if (!active) return;
      setActivities([]);
      setNotices([]);
      setSessionUpdates([]);setNextSession(null);
      setEmotionUpdates([]);
      setNextEmotion(null);
      setNext(null);
      setUnreadStatus(null);
      setError("Não foi possível carregar as atualizações.");
    }).finally(() => {
      if (!active) return;
      loaded.current = true;
      setLoading(false);
      setRefreshing(false);
    });
    return () => { active = false; fade.stopAnimation(); };
  }, [reload, user?.id, fade]));

  const themeColor = theme.strong;
  const themeSoft = theme.soft;
  const badge = unreadBadgeText(unreadStatus && sessionsUnavailable ? { ...unreadStatus, complete: false } : unreadStatus);
  const sections = useMemo(() => buildSections(activities, notices, emotionUpdates, sessionUpdates, filter), [activities, notices, emotionUpdates, sessionUpdates, filter]);

  function changeFilter(value: Filter) {
    if (filter === value) return;
    if (reduceMotion.current) { setFilter(value); return; }
    Animated.timing(fade, { toValue: 0.65, duration: 75, useNativeDriver: true }).start(() => {
      setFilter(value);
      Animated.timing(fade, { toValue: 1, duration: 160, useNativeDriver: true }).start();
    });
  }

  async function openActivity(item: FeedItem) {
    if (!item.activity || readingId) return;
    const session = item.sessionUpdate;
    if(session && !session.readAt){
      setReadingId(session.id);
      try {
        await api<void>(`/me/session-updates/${session.id}/read`,{method:"PATCH"});
        setSessionUpdates(rows=>rows.map(row=>row.id===session.id?{...row,readAt:new Date().toISOString()}:row));
        try {setUnreadStatus(await fetchUnreadStatus());} catch {setUnreadStatus(null);}
      }catch{setError("Não foi possível confirmar a leitura. Tente novamente.");return;}
      finally{setReadingId(null);}
    }
    const emotion = item.emotionUpdate;
    if (emotion && !emotion.readAt) {
      setReadingId(emotion.id);
      try {
        await api<void>(`/me/emotional-updates/${emotion.id}/read`, {method:"PATCH"});
        setEmotionUpdates(current => current.map(row => row.id === emotion.id
          ? {...row, readAt:new Date().toISOString()} : row));
        try { setUnreadStatus(await fetchUnreadStatus()); }
        catch { setUnreadStatus(null); } // Leitura confirmada; não bloquear navegação por falha do contador.
      } catch {
        setError("Não foi possível confirmar a leitura. Atualize e tente novamente.");
        return;
      } finally { setReadingId(null); }
    }
    router.push({
      pathname: item.activity.kind === "NOTE" ? "/patients/[id]/session-items" : "/patients/[id]/history",
      params: {id:item.activity.patientId},
    });
  }

  async function markRead(notice: ProfessionalNotice) {
    if (notice.readAt || readingId) return;
    setReadingId(notice.id);
    try {
      await api<void>(`/me/notifications/${notice.id}/read`, { method: "PATCH" });
      setNotices((previous) => previous.map((item) => item.id === notice.id
        ? { ...item, readAt: new Date().toISOString() } : item));
      setUnreadStatus((previous) => previous ? { ...previous, count: Math.max(0, previous.count - 1) } : null);
    } catch {
      setError("Não foi possível marcar este aviso como lido.");
    } finally { setReadingId(null); }
  }

  async function loadMore() {
    if ((!next && !nextEmotion && !nextSession) || fetchingMore) return;
    setFetchingMore(true);
    try {
      if (next) {
        const query = `?before=${encodeURIComponent(next.before)}&beforeId=${encodeURIComponent(next.beforeId)}`;
        const result = await api<ProfessionalNoticePage>(`/me/notifications${query}`);
        setNotices(previous => [...previous, ...result.items.filter(item => !previous.some(old => old.id === item.id))]);
        setNext(result.next);
      }
      if(nextSession){
        const result=await api<SessionUpdatePage>(`/me/session-updates?before=${encodeURIComponent(nextSession.before)}&beforeId=${nextSession.beforeId}`);
        setSessionUpdates(rows=>[...rows,...result.items.filter(item=>!rows.some(row=>row.id===item.id))]);setNextSession(result.next);
      }
      if (nextEmotion) {
        const query = `?before=${encodeURIComponent(nextEmotion.before)}&beforeId=${encodeURIComponent(nextEmotion.beforeId)}`;
        const result = await api<EmotionUpdatePage>(`/me/emotional-updates${query}`);
        setEmotionUpdates(previous => [...previous, ...result.items.filter(item => !previous.some(old => old.id === item.id))]);
        setNextEmotion(result.next);
      }
    } catch { setError("Não foi possível carregar outros avisos."); }
    finally { setFetchingMore(false); }
  }

  const handleRefresh = () => { setRefreshing(true); setReload((value) => value + 1); };

  function renderRow(item: FeedItem, index: number, length: number) {
    const unread = Boolean((item.notice && !item.notice.readAt) || (item.emotionUpdate && !item.emotionUpdate.readAt) || (item.sessionUpdate && !item.sessionUpdate.readAt));
    const name = item.activity?.name ?? noticeTitle(item.notice!.kind);
    const description = item.activity ? activityDescription(item.activity) : item.notice!.message;
    const ico = eventIcon(item);
    return (
      <Pressable
        key={item.id}
        accessibilityRole="button"
        accessibilityLabel={`${name}. ${description}. ${unread ? "Não lido, tocar para marcar como lido" : item.notice ? "Aviso lido" : "Abrir acompanhamento"}.`}
        onPress={() => item.activity ? void openActivity(item) : void markRead(item.notice!)}
        disabled={Boolean(readingId || (item.notice && item.notice.readAt))}
        style={({ pressed }) => [
          styles.row,
          index === 0 && styles.firstRow,
          index === length - 1 && styles.lastRow,
          index > 0 && styles.separatedRow,
          pressed && styles.pressed,
        ]}
      >
        {item.activity ? (
          <PatientPhotoAvatar
            displayName={item.activity.name}
            path={`/psychologist/patients/${item.activity.patientId}/photo`}
            available={photoIds.has(item.activity.patientId)}
            identityKey={user?.id ?? ""}
            size={43}
          />
        ) : (
          <View style={styles.accountAvatar}><Ionicons name="notifications-outline" color={themeColor} size={21} /></View>
        )}
        <View style={styles.rowCopy}>
          <View style={styles.rowNameLine}>
            <Text style={styles.rowName} numberOfLines={1}>{name}</Text>
            {unread ? <View style={styles.newDot} accessibilityLabel="Não lida" /> : null}
          </View>
          <Text style={styles.rowDescription} numberOfLines={2}>{description}</Text>
          <Text style={styles.rowDate}>{formatActivityDate(item.when)}</Text>
        </View>
        <View style={[styles.eventIcon, { backgroundColor: ico.background }]}>
          <Ionicons name={ico.name} color={ico.color} size={19} />
        </View>
        <Ionicons name={item.notice && item.notice.readAt ? "checkmark" : "chevron-forward"} size={17} color="#5F7069" />
      </Pressable>
    );
  }

  if (!theme.ready) {
    return (
      <SafeAreaView style={styles.themePending} edges={["top", "bottom"]}>
        <StatusBar barStyle="dark-content" backgroundColor={CREAM} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <StatusBar barStyle="dark-content" backgroundColor={CREAM} />
      <SectionList
        sections={sections}
        keyExtractor={(item) => item.id}
        style={styles.page}
        contentContainerStyle={styles.content}
        stickySectionHeadersEnabled={false}
        showsVerticalScrollIndicator={false}
        refreshing={refreshing}
        onRefresh={handleRefresh}
        ListHeaderComponent={(
          <View>
            <View style={styles.topRow}>
              <Pressable accessibilityRole="button" accessibilityLabel="Voltar" onPress={() => router.back()} hitSlop={10} style={styles.backButton}>
                <Ionicons name="arrow-back" size={23} color={themeColor} />
              </Pressable>
              <Text style={styles.title}>Atualizações</Text>
              {badge ? (
                <View style={styles.unreadCount} accessible accessibilityLabel={`${badge} notificações não lidas`}>
                  <Text style={styles.unreadCountText}>{badge}</Text>
                </View>
              ) : null}
            </View>
            <Text style={styles.subtitle}>Registros e notas compartilhadas pelos seus pacientes.</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
              {FILTERS.map((option) => {
                const selected = filter === option.value;
                return (
                  <Pressable
                    key={option.value}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => changeFilter(option.value)}
                    style={({ pressed }) => [styles.filterPill, selected ? { backgroundColor: themeColor } : styles.filterInactive, pressed && styles.pressed]}
                  >
                    <Ionicons name={option.icon} size={16} color={selected ? colors.textOnAction : themeColor} />
                    <Text style={[styles.filterText, { color: selected ? colors.textOnAction : INK }]}>{option.label}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            {error ? <View style={styles.error}><ErrorText message={error} /><TextButton onPress={handleRefresh}>Tentar novamente</TextButton></View> : null}
            {sessionsUnavailable ? <View style={styles.error}><Text style={styles.serviceHint}>A lista disponível foi carregada. A contagem e o histórico completo de notas e áudios estão temporariamente indisponíveis.</Text><TextButton onPress={handleRefresh}>Tentar novamente</TextButton></View> : null}
            {noticesUnavailable ? <Text style={styles.serviceHint}>Avisos da conta temporariamente indisponíveis.</Text> : null}
            {loading ? <View style={styles.skeleton}><Skeleton height={88} /><Skeleton height={88} /><Skeleton height={88} /></View> : null}
            {!loading && !error && !sessionsUnavailable && !noticesUnavailable && !sections.length ? (
              <View style={styles.empty}>
                <Ionicons name="notifications-outline" size={28} color={themeColor} />
                <Empty title="Nenhuma atualização por aqui" description="As movimentações desta categoria aparecerão aqui." />
              </View>
            ) : null}
          </View>
        )}
        renderSectionHeader={({ section }) => (
          <Animated.View style={[styles.sectionHeader, { opacity: fade }]}>
            <Text style={styles.dayTitle}>{section.title}</Text>
          </Animated.View>
        )}
        renderItem={({ item, index, section }) => (
          <Animated.View style={{ opacity: fade }}>
            {renderRow(item, index, section.data.length)}
          </Animated.View>
        )}
        ListFooterComponent={(
          <View style={styles.footer}>
            {((next && (filter === "ALL" || filter === "GOAL" || filter === "ACTIVITY")) || (nextEmotion && (filter === "ALL" || filter === "EMOTION")) || (nextSession && (filter === "ALL" || filter === "NOTE"))) ? (
              <Pressable accessibilityRole="button" disabled={fetchingMore} onPress={() => void loadMore()} style={[styles.moreButton, { backgroundColor: themeSoft }]}>
                <Text style={[styles.moreText, { color: themeColor }]}>{fetchingMore ? "Carregando..." : "Carregar mais avisos"}</Text>
              </Pressable>
            ) : null}
            <Text style={styles.privacy}>Conteúdos de notas e áudios não aparecem nesta lista.</Text>
          </View>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: CREAM },
  themePending: { flex: 1, backgroundColor: CREAM },
  page: { flex: 1, backgroundColor: CREAM },
  content: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 28 },
  topRow: { flexDirection: "row", alignItems: "center", gap: 11, minHeight: 46 },
  backButton: { width: 32, height: 44, alignItems: "flex-start", justifyContent: "center" },
  title: { flex: 1, color: INK, fontWeight: "800", fontSize: 27, letterSpacing: -0.6, lineHeight: 35, includeFontPadding: false },
  subtitle: { color: MUTED, fontSize: 13, lineHeight: 19, marginTop: 8, maxWidth: 340 },
  unreadCount: { minWidth: 22, height: 22, paddingHorizontal: 6, backgroundColor: RED, borderRadius: 12, justifyContent: "center", alignItems: "center" },
  unreadCountText: { color: "#FFFFFF", fontWeight: "800", fontSize: 11, lineHeight: 14, includeFontPadding: false },
  filters: { paddingVertical: 22, paddingRight: 12, gap: 7 },
  filterPill: { flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 22, minHeight: 38, paddingHorizontal: 13 },
  filterInactive: { backgroundColor: "#EBEFEB", borderWidth: 1, borderColor: "#E4E9E4" },
  filterText: { fontSize: 12, lineHeight: 17, fontWeight: "700" },
  sectionHeader: { marginTop: 8, marginBottom: 12, paddingLeft: 2 },
  dayTitle: { color: INK, fontWeight: "800", fontSize: 19, lineHeight: 25, letterSpacing: -0.35 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 13, paddingVertical: 16, minHeight: 88, backgroundColor: WHITE, borderLeftWidth: 1, borderRightWidth: 1, borderColor: "#EBE8E1" },
  firstRow: { borderTopWidth: 1, borderTopLeftRadius: 19, borderTopRightRadius: 19 },
  lastRow: { borderBottomWidth: 1, borderBottomLeftRadius: 19, borderBottomRightRadius: 19, marginBottom: 16 },
  separatedRow: { borderTopWidth: 1, borderTopColor: "#E9E6E0" },
  rowCopy: { flex: 1, minWidth: 0, gap: 3 },
  rowNameLine: { flexDirection: "row", alignItems: "center", gap: 6 },
  rowName: { color: INK, fontSize: 14.5, fontWeight: "800", lineHeight: 19, includeFontPadding: false, flexShrink: 1 },
  newDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: RED },
  rowDescription: { color: "#394A43", fontSize: 12.5, lineHeight: 17 },
  rowDate: { color: MUTED, fontSize: 11.5, lineHeight: 16 },
  eventIcon: { width: 34, height: 34, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  accountAvatar: { width: 43, height: 43, borderRadius: 22, backgroundColor: "#E7EFEB", alignItems: "center", justifyContent: "center" },
  footer: { paddingTop: 5, paddingBottom: 12, alignItems: "center", gap: 12 },
  moreButton: { minHeight: 44, borderRadius: 22, paddingHorizontal: 22, justifyContent: "center" },
  moreText: { fontSize: 13, fontWeight: "700" },
  privacy: { color: MUTED, fontSize: 11, lineHeight: 16, textAlign: "center" },
  error: { gap: 6, marginBottom: 10 },
  serviceHint: { color: MUTED, fontSize: 12, marginBottom: 10 },
  skeleton: { gap: 9 },
  empty: { marginTop: 16, alignItems: "center", gap: 8 },
  pressed: { opacity: 0.76 },
});
