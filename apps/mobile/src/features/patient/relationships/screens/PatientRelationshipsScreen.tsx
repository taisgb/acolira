import { useCallback, useEffect, useMemo, useState, type ComponentProps } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { router } from "expo-router";

import { api } from "@/lib/api";
import type { HistoryConsent, HistoryScope, Relationship } from "@/lib/types";
import { Screen } from "@/shared/ui";
import { PatientEditorialSpaceHeader } from "@/features/professional-space/components/PatientEditorialSpaceHeader";
import { useProfessionalSpace } from "@/providers/professional-space-provider";
import { colors, radius, spacing } from "@/theme/tokens";

type ConsentOption = {
  value: HistoryScope;
  label: string;
  description: string;
  confirmation: string;
};

const options: readonly ConsentOption[] = [
  {
    value: "NONE",
    label: "A partir do vínculo",
    description: "Sem compartilhar registros anteriores.",
    confirmation: "Registros anteriores ao início deste vínculo deixarão de ser compartilhados.",
  },
  {
    value: "LAST_30_DAYS",
    label: "Últimos 30 dias",
    description: "Inclui os 30 dias anteriores ao vínculo.",
    confirmation: "Os registros dos 30 dias anteriores ao vínculo poderão ser consultados.",
  },
  {
    value: "LAST_90_DAYS",
    label: "Últimos 90 dias",
    description: "Inclui os 90 dias anteriores ao vínculo.",
    confirmation: "Os registros dos 90 dias anteriores ao vínculo poderão ser consultados.",
  },
  {
    value: "ALL_HISTORY",
    label: "Todo o histórico anterior",
    description: "Inclui todos os registros anteriores disponíveis.",
    confirmation: "Todo o histórico anterior disponível poderá ser consultado durante este vínculo.",
  },
];

function formatDate(value: string | null): string {
  if (!value) return "Não informada";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Não informada" : date.toLocaleDateString("pt-BR");
}

function DetailRow({
  icon,
  label,
  value,
}: {
  icon: ComponentProps<typeof Ionicons>["name"];
  label: string;
  value: string;
}) {
  return (
    <View style={styles.detailRow}>
      <Ionicons name={icon} size={18} color={colors.textMuted} />
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value}</Text>
    </View>
  );
}

export default function PatientRelationshipsScreen() {
  const { palette, reload: reloadSpace } = useProfessionalSpace();
  const [relationships, setRelationships] = useState<Relationship[]>([]);
  const [consents, setConsents] = useState<HistoryConsent[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true);
    setError("");
    try {
      const [nextRelationships, nextConsents] = await Promise.all([
        api<Relationship[]>("/relationships?limit=100"),
        api<HistoryConsent[]>("/consents?limit=100"),
      ]);
      setRelationships(nextRelationships);
      setConsents(nextConsents);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível carregar seu acompanhamento.",
      );
    } finally {
      if (showLoading) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(true);
  }, [load]);

  const scopesByRelationship = useMemo(() => {
    const map = new Map<string, HistoryScope>();
    for (const consent of consents) {
      if (!consent.revokedAt && !map.has(consent.relationshipId)) {
        map.set(consent.relationshipId, consent.scope);
      }
    }
    return map;
  }, [consents]);

  const orderedRelationships = useMemo(
    () => [...relationships].sort((a, b) => Number(b.status === "ACTIVE") - Number(a.status === "ACTIVE")),
    [relationships],
  );

  async function updateScope(id: string, scope: HistoryScope) {
    if (busyId) return;
    setBusyId(id);
    setError("");
    try {
      if (scope === "NONE") {
        await api(`/relationships/${id}/history-consent`, { method: "DELETE" });
      } else {
        await api(`/relationships/${id}/history-consent`, {
          method: "PUT",
          body: JSON.stringify({ scope }),
        });
      }
      await load();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível atualizar o histórico compartilhado.",
      );
    } finally {
      setBusyId(null);
    }
  }

  function confirmScope(relationship: Relationship, option: ConsentOption) {
    if (busyId || relationship.status !== "ACTIVE") return;
    Alert.alert(
      "Atualizar histórico compartilhado?",
      `${option.confirmation}\n\nEssa escolha vale apenas para este vínculo e pode ser alterada depois.`,
      [
        { text: "Cancelar", style: "cancel" },
        { text: "Confirmar", onPress: () => void updateScope(relationship.id, option.value) },
      ],
    );
  }

  async function endRelationship(id: string) {
    if (busyId) return;
    setBusyId(id);
    setError("");
    try {
      await api<void>(`/relationships/${id}/end`, { method: "POST" });
      await reloadSpace(true);
      await load();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível encerrar o vínculo.",
      );
    } finally {
      setBusyId(null);
    }
  }

  function confirmEnd(relationship: Relationship) {
    if (busyId || relationship.status !== "ACTIVE") return;
    Alert.alert(
      "Encerrar este vínculo?",
      "A profissional deixará de ter acesso aos dados por meio deste vínculo. Sua conta e seus registros serão preservados.",
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Encerrar vínculo",
          style: "destructive",
          onPress: () => void endRelationship(relationship.id),
        },
      ],
    );
  }

  return (
    <Screen edges={["top", "left", "right"]}>
      <PatientEditorialSpaceHeader />

      <View style={styles.intro}>
        <Text style={styles.title} accessibilityRole="header">
          Meu acompanhamento
        </Text>
        <Text style={styles.description}>
          Você decide quais registros anteriores ao vínculo podem ser compartilhados
          com quem acompanha você em terapia.
        </Text>
      </View>

      {loading ? (
        <View style={styles.loading} accessibilityLabel="Carregando acompanhamento">
          <ActivityIndicator color={palette.strong} />
          <Text style={styles.muted}>Carregando seu acompanhamento...</Text>
        </View>
      ) : (
        <>
          {error ? (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle-outline" size={20} color={colors.danger} />
              <Text style={styles.errorText} accessibilityRole="alert">{error}</Text>
              {relationships.length === 0 ? (
                <Pressable onPress={() => void load(true)} accessibilityRole="button">
                  <Text style={styles.retry}>Tentar novamente</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {orderedRelationships.length === 0 && !error ? (
            <View style={styles.emptyCard}>
              <Ionicons name="people-outline" size={27} color={palette.strong} />
              <Text style={styles.emptyTitle}>Nenhum vínculo no momento</Text>
              <Text style={styles.muted}>
                Você pode continuar registrando suas emoções e usando o Acolira sem
                vínculo profissional ativo.
              </Text>
            </View>
          ) : null}

          {orderedRelationships.map((relationship) => {
            const active = relationship.status === "ACTIVE";
            const currentScope = scopesByRelationship.get(relationship.id) ?? "NONE";
            const currentOption = options.find((option) => option.value === currentScope) ?? options[0];
            const disabled = busyId !== null;

            return (
              <View key={relationship.id} style={styles.relationshipBlock}>
                <View style={[styles.statusCard, { borderColor: palette.border }]}>
                  <View style={[styles.statusHead, { backgroundColor: palette.faint }]}>
                    <View style={[styles.statusIcon, { backgroundColor: palette.soft }]}>
                      <Ionicons
                        name={active ? "link-outline" : "close-circle-outline"}
                        size={22}
                        color={palette.strong}
                      />
                    </View>
                    <Text style={styles.statusTitle}>
                      {active ? "Vínculo ativo" : "Vínculo encerrado"}
                    </Text>
                    <View style={[styles.statusPill, active ? styles.activePill : styles.endedPill]}>
                      <View style={[styles.statusDot, { backgroundColor: active ? colors.positive : colors.textMuted }]} />
                      <Text style={[styles.statusPillText, { color: active ? colors.positive : colors.textMuted }]}>
                        {active ? "Ativo" : "Encerrado"}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.details}>
                    <DetailRow icon="calendar-outline" label="Início" value={formatDate(relationship.startedAt)} />
                    {active ? (
                      <>
                        <View style={styles.rule} />
                        <DetailRow
                          icon="layers-outline"
                          label="Histórico anterior"
                          value={currentOption?.label ?? "A partir do vínculo"}
                        />
                      </>
                    ) : relationship.endedAt ? (
                      <>
                        <View style={styles.rule} />
                        <DetailRow icon="calendar-clear-outline" label="Encerramento" value={formatDate(relationship.endedAt)} />
                      </>
                    ) : null}
                  </View>
                </View>

                {active ? (
                  <>
                    <View style={styles.sectionIntro}>
                      <Text style={styles.sectionTitle} accessibilityRole="header">Histórico anterior</Text>
                      <Text style={styles.muted}>
                        Escolha o período anterior ao início do vínculo que deseja autorizar.
                        Isso não altera seus registros.
                      </Text>
                    </View>

                    <View style={styles.options} accessibilityRole="radiogroup" accessibilityLabel="Permissão de histórico anterior">
                      {options.map((option) => {
                        const selected = currentScope === option.value;
                        return (
                          <Pressable
                            key={option.value}
                            testID={`relationship-scope-${option.value}`}
                            accessibilityRole="radio"
                            accessibilityLabel={option.label}
                            accessibilityHint={option.description}
                            accessibilityState={{ checked: selected, disabled }}
                            disabled={disabled}
                            onPress={() => { if (!selected) confirmScope(relationship, option); }}
                            style={({ pressed }) => [
                              styles.option,
                              { borderColor: selected ? palette.strong : colors.border },
                              selected && { backgroundColor: palette.strong },
                              pressed && !disabled && styles.pressed,
                              disabled && styles.disabled,
                            ]}
                          >
                            <View style={[styles.radio, selected && styles.radioSelected]}>
                              {selected ? <Ionicons name="checkmark" size={16} color={palette.strong} /> : null}
                            </View>
                            <View style={styles.optionCopy}>
                              <Text style={[styles.optionTitle, selected && styles.optionSelectedText]}>
                                {option.label}
                              </Text>
                              <Text style={[styles.optionDescription, selected && styles.optionSelectedDescription]}>
                                {option.description}
                              </Text>
                            </View>
                          </Pressable>
                        );
                      })}
                    </View>

                    {busyId === relationship.id ? (
                      <View style={styles.updating}>
                        <ActivityIndicator size="small" color={palette.strong} />
                        <Text style={styles.muted}>Atualizando permissões...</Text>
                      </View>
                    ) : null}

                    <View style={styles.dangerSection}>
                      <View style={styles.dangerIntro}>
                        <Ionicons name="alert-circle-outline" size={23} color={colors.danger} />
                        <View style={styles.dangerCopy}>
                          <Text style={styles.dangerTitle}>Encerrar vínculo</Text>
                          <Text style={styles.dangerDescription}>
                            Revoga o acesso deste vínculo. Seus registros continuam na sua conta.
                          </Text>
                        </View>
                      </View>
                      <Pressable
                        testID="relationship-end"
                        accessibilityRole="button"
                        accessibilityLabel="Encerrar vínculo"
                        disabled={disabled}
                        onPress={() => confirmEnd(relationship)}
                        style={({ pressed }) => [styles.dangerButton, pressed && styles.pressed, disabled && styles.disabled]}
                      >
                        <Ionicons name="close-circle-outline" size={18} color="#FFFFFF" />
                        <Text style={styles.dangerButtonText}>Encerrar vínculo</Text>
                      </Pressable>
                    </View>
                  </>
                ) : null}
              </View>
            );
          })}
        </>
      )}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Voltar"
        onPress={() => router.back()}
        style={({ pressed }) => [
          styles.backButton,
          { borderColor: palette.border },
          pressed && styles.pressed,
        ]}
      >
        <Text style={[styles.backText, { color: palette.strong }]}>Voltar</Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  intro: { gap: 8, marginTop: 22 },
  title: { fontSize: 27, fontWeight: "800", letterSpacing: -0.6, lineHeight: 34, color: colors.text },
  description: { fontSize: 13.5, lineHeight: 20, color: colors.textMuted },
  loading: { minHeight: 180, justifyContent: "center", alignItems: "center", gap: spacing.md },
  muted: { fontSize: 12.5, lineHeight: 19, color: colors.textMuted },
  errorBox: { borderRadius: radius.md, backgroundColor: colors.dangerSoft, padding: spacing.md, flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 },
  errorText: { fontSize: 13, lineHeight: 19, color: colors.danger, flex: 1 },
  retry: { color: colors.danger, fontWeight: "700", padding: 5 },
  emptyCard: { alignItems: "center", padding: 24, gap: 10, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  emptyTitle: { fontSize: 16, fontWeight: "800", color: colors.text },
  relationshipBlock: { gap: 17 },
  statusCard: { borderWidth: 1, borderRadius: 19, backgroundColor: colors.surface, overflow: "hidden" },
  statusHead: { minHeight: 65, flexDirection: "row", alignItems: "center", paddingHorizontal: 14, gap: 9 },
  statusIcon: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  statusTitle: { flex: 1, fontSize: 17, color: colors.text, fontWeight: "800" },
  statusPill: { borderRadius: 99, paddingVertical: 6, paddingHorizontal: 9, flexDirection: "row", alignItems: "center", gap: 6 },
  activePill: { backgroundColor: "#E3F1E8" },
  endedPill: { backgroundColor: colors.surfaceMuted },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  statusPillText: { fontSize: 11, fontWeight: "800" },
  details: { paddingVertical: 7, paddingHorizontal: 14 },
  detailRow: { flexDirection: "row", alignItems: "center", paddingVertical: 12, gap: 8 },
  detailLabel: { flex: 1, color: colors.textMuted, fontSize: 12.5, fontWeight: "700" },
  detailValue: { maxWidth: "52%", flexShrink: 1, textAlign: "right", fontSize: 12.5, fontWeight: "700", color: colors.text },
  rule: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: 26 },
  sectionIntro: { gap: 6 },
  sectionTitle: { fontSize: 19, lineHeight: 25, fontWeight: "800", letterSpacing: -0.35, color: colors.text },
  options: { gap: 8 },
  option: { minHeight: 63, borderRadius: 15, borderWidth: 1, flexDirection: "row", alignItems: "center", paddingVertical: 11, paddingHorizontal: 12, gap: 12, backgroundColor: colors.surface },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.textSubtle, alignItems: "center", justifyContent: "center" },
  radioSelected: { backgroundColor: colors.surface, borderColor: colors.textOnAction },
  optionCopy: { flex: 1, gap: 3 },
  optionTitle: { fontSize: 13.5, fontWeight: "800", color: colors.text },
  optionDescription: { fontSize: 11.5, lineHeight: 17, color: colors.textMuted },
  optionSelectedText: { color: colors.textOnAction },
  optionSelectedDescription: { color: "#F4F3F5" },
  updating: { flexDirection: "row", alignItems: "center", gap: 8 },
  dangerSection: { gap: 12, borderWidth: 1, borderColor: "#EAD3D3", backgroundColor: "#FBF3F3", borderRadius: 18, padding: 14, marginTop: 2 },
  dangerIntro: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  dangerCopy: { flex: 1, gap: 4 },
  dangerTitle: { fontSize: 14.5, fontWeight: "800", color: colors.danger },
  dangerDescription: { fontSize: 12, lineHeight: 18, color: colors.textMuted },
  dangerButton: { minHeight: 45, borderRadius: 12, backgroundColor: colors.danger, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  dangerButtonText: { color: "#FFFFFF", fontWeight: "800", fontSize: 13 },
  backButton: { minHeight: 48, borderWidth: 1, borderRadius: 14, backgroundColor: colors.surface, justifyContent: "center", alignItems: "center" },
  backText: { fontSize: 14, fontWeight: "800" },
  pressed: { opacity: 0.82 },
  disabled: { opacity: 0.55 },
});
