import { ProfessionalHomeHeader } from "../components/ProfessionalHomeHeader";
import { ProfessionalHomeFocus } from "../components/ProfessionalHomeFocus";
import { ProfessionalGlamGlassQuickActions } from "../components/ProfessionalGlamGlassQuickActions";
import type { ProfessionalHomeFocus as ProfessionalHomeFocusData } from "../model/home-focus";
import { fetchUnreadStatus, unreadBadgeText, type UnreadStatus } from "@/features/professional/notifications/model/unread";
import { api } from "@/lib/api";
import type { Entitlements, ProfessionalDashboard } from "@/lib/types";
import { useProfessionalVisualTheme } from "@/features/professional-space/model/use-professional-visual-theme";
import { useAuth } from "@/providers/auth-provider";
import { Empty, ErrorText, Skeleton, TextButton } from "@/shared/ui";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useRef, useState } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { colors } from "@/theme/tokens";


const GREEN = colors.primary;
const CREAM = "#F8F6F1";
const INK = "#213530";
const MUTED = "#60716B";


export default function ProfessionalHomeScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const theme = useProfessionalVisualTheme();
  const { width } = useWindowDimensions();
  const compact = width < 370;
  const [dashboard, setDashboard] = useState<ProfessionalDashboard | null>(null);
  const [focusData, setFocusData] = useState<ProfessionalHomeFocusData | null>(null);
  const [focusLoading, setFocusLoading] = useState(true);
  const [actionPermissions, setActionPermissions] = useState<{ownerId: string; rights: Entitlements} | null>(null);
  const [patientPhotos, setPatientPhotos] = useState<{ ownerId: string; ids: Set<string> }>({ownerId: '', ids: new Set()});
  const visiblePhotoIds = patientPhotos.ownerId === (user?.id ?? '') ? patientPhotos.ids : new Set<string>();
  const [unreadStatus, setUnreadStatus] = useState<UnreadStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const hasLoaded = useRef(false);

  useFocusEffect(useCallback(() => {
    let active = true;
    if (!hasLoaded.current) setLoading(true);
    setError("");
    void Promise.all([
      api<ProfessionalDashboard>("/psychologist/dashboard"),
      fetchUnreadStatus().catch(() => null),
    ]).then(([overview, unread]) => {
      if (!active) return;
      setDashboard(overview);
      setUnreadStatus(unread);
    }).catch(() => {
      if (!active) return;
      // Não manter dados de pacientes em cache quando a autorização pode ter mudado.

      setDashboard(null);
      setUnreadStatus(null);
      setError("Não foi possível atualizar o acompanhamento. Confira sua conexão e tente novamente.");
    }).finally(() => {
      if (!active) return;
      hasLoaded.current = true;
      setLoading(false);
      setRefreshing(false);
    });
    return () => { active = false; };
  }, [reload, user?.id]));

  //Somente espaços profissionais ativos e autorizados podem sobrescrever a paleta institucional.
  const headerTopColor = theme.strong;

  useFocusEffect(useCallback(() => {
    let active = true;
    setFocusLoading(true);
    setFocusData(null);
    void Promise.allSettled([
      api<ProfessionalHomeFocusData>("/psychologist/home-focus"),
      api<Entitlements>("/subscriptions/me/entitlements"),
    ]).then(([focusResult, rightsResult]) => {
      if (!active) return;
      setFocusData(focusResult.status === "fulfilled" ? focusResult.value : null);
      setActionPermissions(rightsResult.status === "fulfilled" && user?.id
        ? { ownerId: user.id, rights: rightsResult.value }
        : null);
    }).finally(() => { if (active) setFocusLoading(false); });
    return () => { active = false; };
  }, [user?.id, reload]));

  useFocusEffect(useCallback(() => {
    let active = true;
    const ownerId = user?.id;
    if (!ownerId) return () => {active = false;};
    void api<string[]>("/psychologist/patients/photo-ids")
      .then(ids => {
        if (active) setPatientPhotos({ownerId, ids: new Set(ids)});
      })
      .catch(() => {
        if (active) setPatientPhotos({ownerId, ids: new Set()});
      });
    return () => {active = false;};
  }, [user?.id, reload]));

  const firstName = user?.displayName?.trim().split(/\s+/)[0] ?? "";
  const initials = user?.displayName?.trim().split(/\s+/).slice(0, 2)
    .map(part => part[0]).join("").toLocaleUpperCase("pt-BR") || "P";
  const navigate = (path: string) => router.push(path as never);
  const refresh = () => { setRefreshing(true); setReload(value => value + 1); };


  if (!theme.ready) {
    return (
      <SafeAreaView style={styles.themePending} edges={["top"]}>
        <StatusBar barStyle="dark-content" backgroundColor={CREAM} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: headerTopColor }]} edges={["top"]}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.page}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={GREEN} colors={[GREEN]} progressBackgroundColor="#FFFDF8" />}
      >
        <ProfessionalHomeHeader
          compact={compact}
          name={firstName}
          initials={initials}
          hasUnread={Boolean(unreadBadgeText(unreadStatus))}
          unreadBadgeLabel={unreadBadgeText(unreadStatus)}
          topColor={headerTopColor}
          onNotifications={() => navigate("/(psychologist)/notifications")}
          onProfile={() => navigate("/(psychologist)/(tabs)/profile")}
        />

        <View style={[styles.main, compact && styles.mainCompact]}>
          <View style={styles.summaryCard}>
            <View style={styles.summaryHeading}>
              <View style={[styles.summaryBadge, { backgroundColor: `${headerTopColor}20` }]}>
                <Ionicons name="stats-chart-outline" size={22} color={headerTopColor} />
              </View>
              <View style={styles.summaryHeadingCopy}>
                <Text style={styles.summaryTitle}>Seu espaço de acompanhamento</Text>
                <Text style={styles.summarySubtitle}>Um panorama da sua prática</Text>
              </View>
            </View>
            {loading ? (
              <View style={styles.metricsLoading}>
                <Skeleton height={75} width="30%" />
                <Skeleton height={75} width="30%" />
                <Skeleton height={75} width="30%" />
              </View>
            ) : dashboard ? (
              <View style={styles.metrics}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${dashboard.patientCount} ${dashboard.patientCount === 1 ? "paciente ativo" : "pacientes ativos"}. Consultar pacientes.`}
                  onPress={() => navigate("/(psychologist)/(tabs)/patients")}
                  style={({ pressed }) => [styles.metric, pressed && styles.pressed]}
                >
                  <View style={[styles.metricIcon, styles.metricIconGreen]}>
                    <Ionicons name="people-outline" size={19} color="#257554" />
                  </View>
                  <Text style={styles.metricValue}>{dashboard.patientCount}</Text>
                  <Text style={styles.metricLabel}>Pacientes ativos</Text>
                </Pressable>
                <View style={[styles.metric, styles.metricSeparator]}>
                  <View style={[styles.metricIcon, styles.metricIconBlue]}>
                    <Ionicons name="document-text-outline" size={19} color="#247F9C" />
                  </View>
                  <Text style={styles.metricValue}>{dashboard.recordCount24Hours}</Text>
                  <Text style={styles.metricLabel}>Registros · 24h</Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${dashboard.pendingInvitationCount} ${dashboard.pendingInvitationCount === 1 ? "convite pendente" : "convites pendentes"}. Consultar convites.`}
                  onPress={() => navigate("/(psychologist)/(tabs)/invitations")}
                  style={({ pressed }) => [styles.metric, styles.metricSeparator, pressed && styles.pressed]}
                >
                  <View style={[styles.metricIcon, styles.metricIconPeach]}>
                    <Ionicons name="mail-unread-outline" size={19} color="#A36B37" />
                  </View>
                  <Text style={styles.metricValue}>{dashboard.pendingInvitationCount}</Text>
                  <Text style={styles.metricLabel}>Convites pendentes</Text>
                </Pressable>
              </View>
            ) : null}
          </View>

          {error && !loading ? (
            <View style={styles.error}>
              <ErrorText message={error} />
              <TextButton onPress={refresh}>Tentar novamente</TextButton>
            </View>
          ) : null}

          <ProfessionalHomeFocus
            data={focusData}
            loading={focusLoading}
            color={headerTopColor}
            patientId={dashboard?.patients[0]?.id}
            patientName={dashboard?.patients[0]?.displayName}
            activePatientCount={dashboard?.patientCount}
            photoIds={visiblePhotoIds}
            identityKey={user?.id ?? ""}
            onOpenPatient={id => router.push({pathname: "/patients/[id]", params: {id}})}
            onPatients={() => navigate("/(psychologist)/(tabs)/patients")}
            onGoals={() => navigate("/(psychologist)/(tabs)/patients?action=goal")}
            onFocus={kind => navigate(`/(psychologist)/focus?category=${kind}`)}
          />

          <ProfessionalGlamGlassQuickActions
            accent={theme.strong}
            softAccent={theme.soft}
            personalized={theme.personalized}
            canCreateGoal={focusLoading && !actionPermissions ? undefined : Boolean((actionPermissions && actionPermissions.ownerId === user?.id && actionPermissions.rights.CARE_GOALS === true) || focusData?.goalsAvailable === true)}
            canIndicateActivity={focusLoading && !actionPermissions ? undefined : Boolean(actionPermissions && actionPermissions.ownerId === user?.id && actionPermissions.rights.THERAPEUTIC_LIBRARY === true)}
            onInvite={() => navigate("/(psychologist)/invitations/manage")}
            onCreateGoal={() => navigate("/(psychologist)/(tabs)/patients?action=goal")}
            onIndicateActivity={() => navigate("/(psychologist)/(tabs)/patients?action=tool")}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: GREEN },
  themePending: { flex: 1, backgroundColor: CREAM },
  scroll: { flex: 1, backgroundColor: CREAM },
  page: { flexGrow: 1, paddingBottom: 28, backgroundColor: CREAM },
  main: { marginTop: -49, paddingHorizontal: 17, gap: 17 },
  mainCompact: { paddingHorizontal: 13, gap: 16 },
  summaryCard: { backgroundColor: "#FFFCF8", borderRadius: 23, padding: 16, borderColor: "#EEEFE9", borderWidth: 1, shadowColor: "#233B2C", shadowOpacity: 0.09, shadowRadius: 15, shadowOffset: { width: 0, height: 4 }, elevation: 4 },
  summaryHeading: { flexDirection: "row", alignItems: "center", gap: 10 },
  summaryBadge: { width: 44, height: 44, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  summaryHeadingCopy: { flex: 1, minWidth: 0 },
  summaryTitle: { color: INK, fontSize: 16.5, lineHeight: 21, fontWeight: "800", letterSpacing: -0.35 },
  summarySubtitle: { color: MUTED, fontSize: 12, lineHeight: 16, marginTop: 2 },
  metricsLoading: { flexDirection: "row", gap: 10, marginTop: 17, justifyContent: "space-between" },
  metrics: { flexDirection: "row", marginTop: 16, alignItems: "stretch" },
  metric: { flex: 1, minWidth: 0, alignItems: "center", justifyContent: "flex-start", gap: 3, minHeight: 98, paddingHorizontal: 3 },
  metricSeparator: { borderLeftWidth: 1, borderLeftColor: "#E5E9E1" },
  metricIcon: { width: 32, height: 32, borderRadius: 12, alignItems: "center", justifyContent: "center", marginBottom: 1 },
  metricIconGreen: { backgroundColor: "#E5F1E8" },
  metricIconBlue: { backgroundColor: "#E5F1F7" },
  metricIconPeach: { backgroundColor: "#F8EEE4" },
  metricValue: { color: GREEN, fontSize: 26, lineHeight: 31, fontWeight: "800", fontVariant: ["tabular-nums"] },
  metricLabel: { color: MUTED, fontSize: 11.5, lineHeight: 16, textAlign: "center" },
  error: { paddingHorizontal: 2, gap: 5 },
  sectionTitle: { flexShrink: 1, color: INK, fontSize: 19, lineHeight: 25, fontWeight: "800", letterSpacing: -0.35 },
  actionHeading: { marginTop: 3 },
  actions: { flexDirection: "row", gap: 8 },
  actionsWrapped: { flexWrap: "wrap" },
  actionCard: { flex: 1, minWidth: 0, minHeight: 104, paddingHorizontal: 5, paddingVertical: 11, borderRadius: 18, borderColor: "#E4EDE3", borderWidth: 1, backgroundColor: "#E9F0E7", alignItems: "center", justifyContent: "center", gap: 9 },
  actionCardWide: { flexBasis: "46%", minHeight: 96 },
  actionText: { color: GREEN, fontSize: 11.5, lineHeight: 16, fontWeight: "800", textAlign: "center" },
  pressed: { opacity: 0.74 },
});
