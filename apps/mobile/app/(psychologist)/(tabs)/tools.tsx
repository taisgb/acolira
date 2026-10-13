import { useCallback, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect, useRouter } from "expo-router";
import { api } from "@/lib/api";
import type { PatientSummary, ToolCatalogItem } from "@/lib/types";
import { Empty, ErrorText, Loading, Screen, SectionHeader, Subtitle, Title } from "@/components/ui";
import { colors, radius, spacing } from "@/theme/tokens";

function toolIcon(name: string): keyof typeof Ionicons.glyphMap {
  const value = name.toLocaleLowerCase("pt-BR");
  if (value.includes("respira")) return "pulse-outline";
  if (value.includes("ground")) return "footsteps-outline";
  if (value.includes("pensamento")) return "document-text-outline";
  if (value.includes("pausa") || value.includes("presente")) return "leaf-outline";
  return "sparkles-outline";
}

export default function ProfessionalToolsScreen() {
  const router = useRouter();
  const [patients, setPatients] = useState<PatientSummary[]>([]);
  const [catalog, setCatalog] = useState<ToolCatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const [patientRows, catalogRows] = await Promise.all([
        api<PatientSummary[]>("/psychologist/patients?limit=100&offset=0"),
        api<ToolCatalogItem[]>("/therapeutic-tools").catch(() => []),
      ]);
      setPatients(patientRows); setCatalog(catalogRows);
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível carregar as ferramentas."); }
    finally { setLoading(false); }
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));
  const visibleCatalog = useMemo(() => catalog, [catalog]);
  if (loading) return <Loading />;

  return (
    <Screen>
      <Title>Ferramentas</Title>
      <Subtitle>Consulte a biblioteca e acompanhe indicações, atividades e materiais de cada paciente.</Subtitle>
      {error ? <ErrorText message={error} /> : null}

      <View style={styles.summary}>
        <View style={styles.summaryIcon}><Ionicons name="sparkles" size={21} color={colors.primary} /></View>
        <View style={styles.summaryCopy}><Text style={styles.summaryValue}>{catalog.length}</Text><Text style={styles.summaryLabel}>{catalog.length === 1 ? "ferramenta disponível" : "ferramentas disponíveis"}</Text></View>
      </View>

      <SectionHeader title="Biblioteca" />
      {visibleCatalog.length === 0 ? <Empty title="Biblioteca indisponível" description="As ferramentas disponíveis aparecerão aqui." /> : (
        <View style={styles.catalogGrid}>
          {visibleCatalog.map((tool) => (
            <View key={tool.toolVersionId} style={styles.toolCard}>
              <View style={styles.toolIcon}><Ionicons name={toolIcon(tool.definition.name)} size={20} color={colors.primary} /></View>
              <Text style={styles.toolName}>{tool.definition.name}</Text>
              <Text numberOfLines={2} style={styles.toolDescription}>{tool.definition.description}</Text>
              <Text style={styles.toolDuration}>{tool.definition.estimatedDuration}</Text>
              {tool.definition.rules.requiresGuidance && <Text style={styles.toolDescription}>Orientação prévia necessária</Text>}
              {tool.definition.rules.requiresContentReview && <Text style={styles.toolDescription}>Revisão do conteúdo necessária antes da indicação</Text>}
            </View>
          ))}
        </View>
      )}

      <SectionHeader title="Acompanhar por paciente" />
      {patients.length === 0 ? <Empty title="Nenhum paciente ativo" description="As indicações e atividades aparecerão aqui quando houver vínculos ativos." /> : (
        <View style={styles.list}>
          {patients.map((patient) => (
            <Pressable key={patient.id} onPress={() => router.push({ pathname: "/patients/[id]/tools", params: { id: patient.id } })} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
              <View style={styles.rowIcon}><Ionicons name="person-outline" size={18} color={colors.primary} /></View>
              <View style={styles.copy}><Text style={styles.name}>{patient.displayName}</Text><Text style={styles.meta}>Indicações, atividades e materiais</Text></View>
              <Ionicons name="chevron-forward" size={19} color={colors.textSubtle} />
            </Pressable>
          ))}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  summary: { flexDirection: "row", alignItems: "center", gap: spacing.sm, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.primaryFaint },
  summaryIcon: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface },
  summaryCopy: { flex: 1 },
  summaryValue: { color: colors.text, fontSize: 22, fontWeight: "800" },
  summaryLabel: { color: colors.textMuted, fontSize: 12 },
  catalogGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  toolCard: { width: "48%", minHeight: 150, padding: spacing.md, gap: 6, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  toolIcon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: colors.primaryFaint },
  toolName: { color: colors.text, fontSize: 14, lineHeight: 18, fontWeight: "700" },
  toolDescription: { color: colors.textMuted, fontSize: 11, lineHeight: 16 },
  toolDuration: { color: colors.primary, fontSize: 11, fontWeight: "700", marginTop: "auto" },
  list: { borderTopWidth: 1, borderTopColor: colors.border },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  rowIcon: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: colors.primaryFaint },
  copy: { flex: 1, gap: 2 },
  name: { color: colors.text, fontSize: 15, fontWeight: "700" },
  meta: { color: colors.textMuted, fontSize: 12 },
  pressed: { opacity: 0.7 },
});
