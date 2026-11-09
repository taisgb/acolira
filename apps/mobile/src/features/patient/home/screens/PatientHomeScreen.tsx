import { EmotionFace } from "@/features/emotions/components/EmotionFace";
import Ionicons from "@expo/vector-icons/Ionicons";
import Svg, { Circle, Path } from "react-native-svg";
import { useCallback, useMemo, useState } from "react";
import { router, useFocusEffect } from "expo-router";
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type ImageSourcePropType,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api } from "@/lib/api";
import { emotionLook, formatRelativeRecordDate, intensityLabel } from "@/features/emotions/model/emotion-presentation";
import type {
  CareGoal,
  Emotion,
  EmotionalRecord,
  Relationship,
  SessionItem,
  ToolAssignment,
} from "@/lib/types";
import { Empty, ErrorText, Loading } from "@/shared/ui";
import { useAuth } from "@/providers/auth-provider";
import { PatientEditorialSpaceHeader } from "@/features/professional-space/components/PatientEditorialSpaceHeader";
import { useProfessionalSpace } from "@/providers/professional-space-provider";
import { colors } from "@/theme/tokens";

const botanicalImage = require("../../../../../assets/patient/home/botanical-top.png") as ImageSourcePropType;

type SummaryState =
  | { status: "loading" }
  | { status: "ready"; count: number }
  | { status: "error" };

/**
 * Apenas o resumo de itens em andamento. A API continua responsável
 * pela autorização e pelo isolamento dos dados do paciente.
 */
const CLOSED_ASSIGNMENT_STATUSES = new Set<string>([
  "COMPLETED",
  "CANCELLED",
  "EXPIRED",
  "REVOKED",
  "WITHDRAWN",
]);

function isOpenAssignment(assignment: ToolAssignment): boolean {
  return !CLOSED_ASSIGNMENT_STATUSES.has(assignment.status);
}

function sessionDescription(count: number, linked: boolean): string {
  if (count === 0) {
    return linked
      ? "Adicione o que deseja compartilhar com a(o) profissional que te acompanha."
      : "Guarde os assuntos que deseja levar para sua sessão.";
  }
  if (count >= 10) {
    return linked ? "Seus itens estão disponíveis para a(o) profissional." : "Seus itens estão disponíveis para a próxima sessão.";
  }
  return linked
    ? `${count} ${count === 1 ? "item" : "itens"} para compartilhar com a(o) profissional.`
    : `${count} ${count === 1 ? "item salvo" : "itens salvos"} para a próxima sessão.`;
}

export default function PatientHome() {
  const { user } = useAuth();
  const { palette } = useProfessionalSpace();
  const { width, height, fontScale } = useWindowDimensions();
  const compact = width < 390 || height < 740;
  const stackQuickAccess = width < 330 || fontScale > 1.35;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [records, setRecords] = useState<EmotionalRecord[]>([]);
  const [relationships, setRelationships] = useState<Relationship[]>([]);
  const [items, setItems] = useState<SessionItem[]>([]);
  const [emotions, setEmotions] = useState<Emotion[]>([]);
  const [activitiesSummary, setActivitiesSummary] = useState<SummaryState>({ status: "loading" });
  const [goalsSummary, setGoalsSummary] = useState<SummaryState>({ status: "loading" });

  const load = useCallback(async () => {
    try {
      const [recordRows, relationshipRows, sessionRows, emotionRows] = await Promise.all([
        api<EmotionalRecord[]>("/emotional-records?limit=50"),
        api<Relationship[]>("/relationships?limit=10"),
        api<SessionItem[]>("/session-items?limit=10"),
        api<Emotion[]>("/emotions/history"),
      ]);
      setRecords(recordRows);
      setRelationships(relationshipRows);
      setItems(sessionRows);
      setEmotions(emotionRows);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível carregar seus registros.");
    } finally {
      setLoading(false);
    }
  }, []);

  // Recarrega também ao voltar do check-in, sem exigir reinício da Home.
  useFocusEffect(useCallback(() => {
    void load();
  }, [load]));

  // Carrega atividades e metas de modo independente para que a falha de
  // uma das APIs não esconda o resultado da outra.
  useFocusEffect(useCallback(() => {
    let valid = true;

    setActivitiesSummary({ status: "loading" });
    setGoalsSummary({ status: "loading" });

    async function loadActivities() {
      try {
        const assignments = await api<ToolAssignment[]>(
          "/me/tool-assignments?limit=100&offset=0",
        );

        if (valid) {
          setActivitiesSummary({
            status: "ready",
            count: assignments.filter(isOpenAssignment).length,
          });
        }
      } catch {
        if (valid) setActivitiesSummary({ status: "error" });
      }
    }

    async function loadGoals() {
      try {
        const [goals, relations] = await Promise.all([
          api<CareGoal[]>("/care-goals"),
          api<Relationship[]>("/relationships?limit=100"),
        ]);

        const activeProfessionals = new Set(
          relations
            .filter((relation) => relation.status === "ACTIVE")
            .map((relation) => relation.psychologistId),
        );

        const count = goals.filter(
          (goal) =>
            goal.status === "ACTIVE" &&
            activeProfessionals.has(goal.psychologistId),
        ).length;

        if (valid) setGoalsSummary({ status: "ready", count });
      } catch {
        if (valid) setGoalsSummary({ status: "error" });
      }
    }

    void loadActivities();
    void loadGoals();

    return () => {
      valid = false;
    };
  }, [user?.id]));

  // Ambas as áreas pertencem à aba Tools. A navegação diretamente para
  // a seção Metas requer também suporte em PatientToolsScreen.
  const goToActivities = () => router.push("/(patient)/(tabs)/tools");
  const goToGoals = () => router.push("/(patient)/(tabs)/tools");

  const byId = useMemo(() => new Map(emotions.map((emotion) => [emotion.id, emotion])), [emotions]);
  const variants = useMemo(() => new Map(
    emotions.flatMap((emotion) => emotion.variants.map((variant) => [variant.id, variant.name] as const)),
  ), [emotions]);

  const firstName = user?.displayName.trim().split(/\s+/)[0] || "";
  const active = relationships.some((relationship) => relationship.status === "ACTIVE");
  const latestRecords = records.slice(0, 2);

  if (loading) return <Loading />;

  return (
    <SafeAreaView style={styles.safe} edges={["top", "left", "right"]}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, compact && styles.contentCompact]}
      >
        <View style={styles.intro}>
          <Image
            source={botanicalImage}
            resizeMode="contain"
            accessibilityIgnoresInvertColors
            accessible={false}
            style={styles.botanical}
          />
          <PatientEditorialSpaceHeader variant="home" />
          <View style={[styles.greeting, compact && styles.greetingCompact]}>
            <Text style={[styles.eyebrow, { color: palette.strong }]}>Início</Text>
            <Text style={styles.title}>{firstName ? `Olá, ${firstName}` : "Olá"}</Text>
            <Text style={styles.subtitle}>Um registro rápido pode ajudar você a perceber padrões ao longo do tempo.</Text>
          </View>
        </View>

        {error ? <ErrorText message={error} /> : null}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Registrar como estou me sentindo agora"
          onPress={() => router.push("/(patient)/record/new")}
          style={({ pressed }) => [styles.checkIn, { backgroundColor: palette.strong }, compact && styles.checkInCompact, pressed && styles.pressed]}
        >
          <View pointerEvents="none" style={styles.checkInDecorA} />
          <View pointerEvents="none" style={styles.checkInDecorB} />
          <View style={[styles.checkIconCircle, compact && styles.checkIconCompact]}>
            <Text style={styles.star}>✦</Text>
          </View>
          <View style={styles.checkCopy}>
            <Text numberOfLines={1} style={styles.checkEyebrow}>CHECK-IN EMOCIONAL</Text>
            <Text style={[styles.checkTitle, compact && styles.checkTitleCompact]}>Como você está agora?</Text>
            <Text style={styles.checkSubtitle}>Leva menos de um minuto.</Text>
          </View>
          <View style={[styles.checkArrowCircle, compact && styles.checkArrowCompact]}>
            <Ionicons name="arrow-forward" size={20} color="#FFFFFF" />
          </View>
        </Pressable>

        <View style={styles.sectionHeader}>
          <Text numberOfLines={1} style={[styles.sectionTitle, compact && styles.sectionTitleCompact]}>Últimos registros</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Ver histórico de emoções"
            hitSlop={10}
            style={styles.historyLink}
            onPress={() => router.push("/(patient)/(tabs)/history")}
          >
            <Text numberOfLines={1} style={[styles.historyText, { color: palette.strong }]}>Ver histórico</Text>
            <Ionicons name="chevron-forward" size={15} color={palette.strong} />
          </Pressable>
        </View>

        {latestRecords.length === 0 ? (
          <Empty title="Nenhum registro ainda" description="Seu histórico aparecerá aqui depois do primeiro check-in emocional." />
        ) : (
          <View style={styles.recordsCard}>
            {latestRecords.map((record, index) => {
              const emotion = byId.get(record.emotionId);
              const look = emotionLook(emotion?.code ?? emotion?.name ?? "");
              const variant = record.emotionVariantId ? variants.get(record.emotionVariantId) : null;
              const meta = `${variant ? `${variant} · ` : ""}${formatRelativeRecordDate(record.occurredAt)}`;
              return (
                <Pressable
                  key={record.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${emotion?.name ?? "Emoção"}, intensidade ${record.intensity} de 5, ${meta}`}
                  onPress={() => router.push({ pathname: "/record/[id]/edit", params: { id: record.id } })}
                  style={({ pressed }) => [styles.record, compact && styles.recordCompact, index > 0 && styles.recordDivider, pressed && styles.recordPressed]}
                >
                  <View style={[styles.emotionBadge, { backgroundColor: look.background }]}>
                    <EmotionFace code={emotion?.code ?? ""} size={28} color={look.foreground} />
                  </View>
                  <View style={styles.recordDetails}>
                    <Text numberOfLines={1} style={styles.recordName}>{emotion?.name ?? "Emoção registrada"}</Text>
                    <Text numberOfLines={1} style={styles.recordMeta}>{meta}</Text>
                  </View>
                  <View style={styles.recordIntensity}>
                    <Text numberOfLines={1} style={styles.intensityLabel}>{intensityLabel(record.intensity)}</Text>
                    <Text style={[styles.intensityValue, { color: palette.strong }]}>{record.intensity}/5</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={17} color={colors.textSubtle} />
                </Pressable>
              );
            })}
          </View>
        )}

        <View style={styles.quickAccessSection}>
          <Text style={styles.quickAccessHeading}>Suas atividades e metas</Text>
          <View style={[styles.quickAccessGrid, stackQuickAccess && styles.quickAccessGridStacked]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Ver atividades"
              onPress={goToActivities}
              style={({ pressed }) => [
                styles.quickAccessCard,
                styles.activityCard,
                stackQuickAccess && styles.quickAccessCardStacked,
                pressed && styles.pressed,
              ]}
            >
              <View pointerEvents="none" style={[styles.quickAccessWave, styles.activityWave]} />
              <View pointerEvents="none" style={[styles.quickAccessWaveFine, styles.activityWaveFine]} />
              <View style={[styles.quickAccessIcon, styles.activityIcon]}>
                <Ionicons name="book-outline" size={20} color="#85518D" />
              </View>
              <View style={styles.quickAccessText}>
                <Text numberOfLines={1} style={styles.quickAccessLabel}>Atividades</Text>
                <Text style={styles.quickAccessDescription}>
                  {activitiesSummary.status === "loading"
                    ? "Carregando…"
                    : activitiesSummary.status === "error"
                      ? "Indisponível"
                      : `${activitiesSummary.count} ${activitiesSummary.count === 1 ? "atividade" : "atividades"} em aberto`}
                </Text>
              </View>
              <View style={styles.quickAccessArrow}>
                <Ionicons name="arrow-forward" size={14} color="#7D6280" />
              </View>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Ver metas"
              onPress={goToGoals}
              style={({ pressed }) => [
                styles.quickAccessCard,
                styles.goalCard,
                stackQuickAccess && styles.quickAccessCardStacked,
                pressed && styles.pressed,
              ]}
            >
              <View pointerEvents="none" style={[styles.quickAccessWave, styles.goalWave]} />
              <View pointerEvents="none" style={[styles.quickAccessWaveFine, styles.goalWaveFine]} />
              <View style={[styles.quickAccessIcon, styles.goalIcon]}>
                <Svg width={22} height={22} viewBox="0 0 24 24" accessible={false}>
                  <Circle cx="10.5" cy="13.5" r="7.3" stroke="#BE6D53" strokeWidth={1.25} fill="none" />
                  <Circle cx="10.5" cy="13.5" r="4.3" stroke="#BE6D53" strokeWidth={1.25} fill="none" />
                  <Circle cx="10.5" cy="13.5" r="1.35" fill="#BE6D53" />
                  <Path d="M10.5 13.5 L19.7 4.3 M16.9 4.3 L19.7 4.3 L19.7 7.1" stroke="#BE6D53" strokeWidth={1.4} fill="none" strokeLinecap="round" strokeLinejoin="round" />
                </Svg>
              </View>
              <View style={styles.quickAccessText}>
                <Text numberOfLines={1} style={styles.quickAccessLabel}>Metas</Text>
                <Text style={styles.quickAccessDescription}>
                  {goalsSummary.status === "loading"
                    ? "Carregando…"
                    : goalsSummary.status === "error"
                      ? "Indisponível"
                      : `${goalsSummary.count} ${goalsSummary.count === 1 ? "meta" : "metas"} em andamento`}
                </Text>
              </View>
              <View style={styles.quickAccessArrow}>
                <Ionicons name="arrow-forward" size={14} color="#876D69" />
              </View>
            </Pressable>
          </View>
        </View>



        {!active ? (
          <View style={styles.notice}>
            <Ionicons name="information-circle-outline" size={19} color={colors.warning} />
            <Text style={styles.noticeText}>Sem vínculo profissional ativo. Seus registros continuam disponíveis para você.</Text>
          </View>
        ) : null}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Abrir para falar na próxima sessão"
          onPress={() => router.push("/(patient)/(tabs)/session")}
          style={({ pressed }) => [styles.sessionCard, { backgroundColor: palette.faint, borderColor: palette.border }, pressed && styles.pressed]}
        >
          <View style={[styles.sessionIcon, { backgroundColor: palette.soft }]}>
            <Ionicons name="document-text-outline" size={23} color={palette.strong} />
          </View>
          <View style={styles.sessionDetails}>
            <Text style={styles.sessionTitle}>Para falar na próxima sessão</Text>
            <Text style={styles.sessionDescription}>{sessionDescription(items.length, active)}</Text>
          </View>
          <Ionicons name="arrow-forward" size={20} color={palette.strong} />
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 32 },
  contentCompact: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 26 },
  intro: { position: "relative", minHeight: 163, overflow: "hidden" },
  botanical: { position: "absolute", right: -44, top: -30, width: 226, height: 205, opacity: 0.8 },
  greeting: { marginTop: 18, gap: 4, paddingBottom: 14 },
  greetingCompact: { marginTop: 8, paddingBottom: 12 },
  eyebrow: { fontSize: 11, fontWeight: "800", letterSpacing: 1.7, lineHeight: 16 },
  title: { fontSize: 29, lineHeight: 36, fontWeight: "800", letterSpacing: -0.8, color: colors.text },
  subtitle: { fontSize: 14, lineHeight: 21, color: colors.textMuted, maxWidth: 314 },
  checkIn: {
    position: "relative", overflow: "hidden", flexDirection: "row", alignItems: "center", gap: 10,
    minHeight: 108, paddingHorizontal: 14, paddingVertical: 14, borderRadius: 24,
    backgroundColor: colors.primary, shadowColor: "#1A463A", shadowOpacity: 0.12,
    shadowRadius: 12, shadowOffset: { width: 0, height: 5 }, elevation: 3,
  },
  checkInCompact: { minHeight: 104, paddingHorizontal: 12, paddingVertical: 12, gap: 8 },
  checkInDecorA: { position: "absolute", right: -60, top: -48, width: 152, height: 152, borderRadius: 76, backgroundColor: "rgba(255,255,255,0.045)" },
  checkInDecorB: { position: "absolute", right: 12, bottom: -83, width: 164, height: 164, borderRadius: 82, backgroundColor: "rgba(255,255,255,0.035)" },
  checkIconCircle: { width: 52, height: 52, borderRadius: 26, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.14)" },
  checkIconCompact: { width: 46, height: 46, borderRadius: 23 },
  star: { color: "#FFFFFF", fontSize: 28, lineHeight: 32 },
  checkCopy: { flex: 1, minWidth: 0, gap: 3 },
  checkEyebrow: { color: "rgba(255,255,255,0.8)", fontSize: 9.5, fontWeight: "800", letterSpacing: 0.75 },
  checkTitle: { color: "#FFFFFF", fontSize: 19, lineHeight: 24, fontWeight: "800", letterSpacing: -0.45 },
  checkTitleCompact: { fontSize: 18, lineHeight: 23 },
  checkSubtitle: { color: "rgba(255,255,255,0.87)", fontSize: 12.5, lineHeight: 17 },
  checkArrowCircle: { width: 38, height: 38, borderRadius: 19, backgroundColor: "rgba(255,255,255,0.12)", justifyContent: "center", alignItems: "center", flexShrink: 0 },
  checkArrowCompact: { width: 32, height: 32, borderRadius: 16 },
  sectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 24, marginBottom: 11 },
  sectionTitle: { color: colors.text, fontSize: 21, lineHeight: 27, fontWeight: "800", letterSpacing: -0.55, flexShrink: 1 },
  sectionTitleCompact: { fontSize: 19, lineHeight: 25 },
  historyLink: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 1, minHeight: 34, flexShrink: 0 },
  historyText: { fontSize: 12.5, fontWeight: "700", lineHeight: 17 },
  recordsCard: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 21, overflow: "hidden" },
  record: { flexDirection: "row", alignItems: "center", gap: 9, minHeight: 78, paddingHorizontal: 13, paddingVertical: 12, backgroundColor: colors.surface },
  recordCompact: { minHeight: 73, paddingHorizontal: 12, paddingVertical: 10, gap: 8 },
  recordDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  recordPressed: { backgroundColor: colors.primaryFaint },
  emotionBadge: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  recordDetails: { flex: 1, minWidth: 0, gap: 3 },
  recordName: { fontSize: 16, lineHeight: 20, fontWeight: "800", color: colors.text },
  recordMeta: { fontSize: 11.5, lineHeight: 17, color: colors.textMuted },
  recordIntensity: { alignItems: "flex-end", minWidth: 44, gap: 1, flexShrink: 0 },
  intensityLabel: { fontSize: 10, lineHeight: 14, color: colors.textMuted, fontWeight: "600" },
  intensityValue: { fontSize: 14, lineHeight: 18, fontWeight: "800" },
  notice: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 11, backgroundColor: colors.surfaceWarm, borderRadius: 14, marginTop: 13 },
  noticeText: { flex: 1, fontSize: 12, lineHeight: 17, color: colors.textMuted },
  sessionCard: { flexDirection: "row", alignItems: "center", gap: 11, minHeight: 92, borderWidth: 1, borderRadius: 21, paddingHorizontal: 13, paddingVertical: 13, marginTop: 14 },
  sessionIcon: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  sessionDetails: { flex: 1, gap: 4, minWidth: 0 },
  sessionTitle: { fontSize: 16, lineHeight: 21, fontWeight: "800", color: colors.text },
  sessionDescription: { fontSize: 12.5, lineHeight: 17, color: colors.textMuted },
  pressed: { opacity: 0.85 },
  quickAccessSection: { marginTop: 16, gap: 9 },
  quickAccessHeading: {
    fontSize: 15.5,
    lineHeight: 21,
    fontWeight: "800",
    letterSpacing: -0.25,
    color: colors.text,
  },
  quickAccessGrid: { flexDirection: "row", alignItems: "stretch", gap: 8 },
  quickAccessGridStacked: { flexDirection: "column" },
  quickAccessCard: {
    flex: 1,
    minWidth: 0,
    minHeight: 76,
    borderRadius: 14,
    paddingHorizontal: 9,
    paddingVertical: 11,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    overflow: "hidden",
  },
  activityCard: { backgroundColor: "#F4EDF5" },
  goalCard: { backgroundColor: "#FAF0EC" },
  quickAccessCardStacked: { flex: 0, width: "100%" },
  // As ondas ficam no fundo. Sem retângulo SVG de largura fixa,
  // que causava recortes visuais em telas com diferentes larguras.
  quickAccessWave: {
    position: "absolute", bottom: -29, right: -19, width: 124, height: 54,
    borderRadius: 80, transform: [{ rotate: "-13deg" }], opacity: 0.62,
  },
  quickAccessWaveFine: {
    position: "absolute", bottom: -33, right: 43, width: 103, height: 43,
    borderRadius: 80, transform: [{ rotate: "12deg" }], opacity: 0.5,
  },
  activityWave: { backgroundColor: "#E2D5E8" },
  activityWaveFine: { backgroundColor: "#EADFEB" },
  goalWave: { backgroundColor: "#EEDBD6" },
  goalWaveFine: { backgroundColor: "#F4E4DF" },
  quickAccessIcon: {
    height: 32,
    width: 32,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  activityIcon: { backgroundColor: "#EEDDF0" },
  goalIcon: { backgroundColor: "#F7E2D8" },
  // A seta e absoluta: nao rouba largura da descricao.
  quickAccessText: { flex: 1, minWidth: 0, gap: 2 },
  quickAccessLabel: {
    fontSize: 11.5,
    lineHeight: 16,
    fontWeight: "800",
    color: "#302334",
  },
  quickAccessDescription: {
    fontSize: 10.5,
    lineHeight: 14,
    color: "#605B62",
  },
  quickAccessArrow: {
    position: "absolute",
    right: 8,
    top: 10,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.96)",
    alignItems: "center",
    justifyContent: "center",
  },


});
