import { useCallback, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect, useRouter } from "expo-router";
import { api } from "@/lib/api";
import type { PatientSummary, ToolCatalogItem } from "@/lib/types";
import { Empty, ErrorText, Loading, Screen, SectionHeader, Subtitle, Title } from "@/shared/ui";
import { colors, radius, spacing } from "@/theme/tokens";
import { useProfessionalVisualTheme } from "@/features/professional-space/model/use-professional-visual-theme";
import { MOBILE_LIBRARY_OBJECTIVES, libraryMobileIcon, matchesMobileLibraryObjective, mobileLibrarySearch, type MobileObjective } from "@/features/tools/model/library-objectives";


export default function ProfessionalToolsScreen() {
  const router = useRouter();
  const theme = useProfessionalVisualTheme();
  const [patients, setPatients] = useState<PatientSummary[]>([]);
  const [catalog, setCatalog] = useState<ToolCatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [objective, setObjective] = useState<MobileObjective>("todas");
  const [query, setQuery] = useState("");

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
  const visibleCatalog = useMemo(() => catalog.filter(tool => {
    if (!matchesMobileLibraryObjective(tool.definition.code, objective)) return false;
    const needle = mobileLibrarySearch(query);
    const definition = tool.definition;
    return !needle || mobileLibrarySearch([definition.name, definition.description, ...definition.goals, ...definition.approaches].join(" ")).includes(needle);
  }), [catalog, objective, query]);
  // Sem tema confirmado não há cor a exibir (evita flash institucional em espaços personalizados).
  if (loading || !theme.ready) return <Loading color={theme.ready ? theme.strong : undefined} />;

  return (
    <Screen>
      <Title>Biblioteca</Title>
      <Subtitle>Consulte a biblioteca e acompanhe indicações, atividades e materiais de cada paciente.</Subtitle>
      {error ? <ErrorText message={error} /> : null}

      <View style={[styles.summary, { backgroundColor: theme.faint }]}>
        <View style={styles.summaryIcon}><Ionicons name="sparkles" size={21} color={theme.strong} /></View>
        <View style={styles.summaryCopy}><Text style={styles.summaryValue}>{catalog.length}</Text><Text style={styles.summaryLabel}>{catalog.length === 1 ? "ferramenta disponível" : "ferramentas disponíveis"}</Text></View>
      </View>

      <SectionHeader title="Biblioteca por objetivo" />
      <TextInput accessibilityLabel="Buscar ferramenta" placeholder="Buscar por nome ou objetivo" placeholderTextColor={colors.textMuted} value={query} onChangeText={setQuery} style={styles.search} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters} accessibilityLabel="Filtros por objetivo">
        <Pressable accessibilityRole="button" accessibilityState={{ selected: objective === "todas" }} style={[styles.filter, objective === "todas" && [styles.filterSelected, { backgroundColor: theme.strong, borderColor: theme.strong }]]} onPress={() => setObjective("todas")}><Text style={[styles.filterText, objective === "todas" && styles.filterTextSelected]}>Todas</Text></Pressable>
        {MOBILE_LIBRARY_OBJECTIVES.map(item => <Pressable key={item.id} accessibilityRole="button" accessibilityState={{ selected: objective === item.id }} style={[styles.filter, objective === item.id && [styles.filterSelected, { backgroundColor: theme.strong, borderColor: theme.strong }]]} onPress={() => setObjective(item.id)}><Text style={[styles.filterText, objective === item.id && styles.filterTextSelected]}>{item.label}</Text></Pressable>)}
      </ScrollView>
      <Text style={styles.count}>{visibleCatalog.length} {visibleCatalog.length === 1 ? "ferramenta encontrada" : "ferramentas encontradas"}</Text>
      {visibleCatalog.length === 0 ? <Empty title={catalog.length ? "Nenhuma ferramenta encontrada" : "Biblioteca indisponível"} description={catalog.length ? "Experimente outro objetivo ou busca." : "As ferramentas disponíveis aparecerão aqui."} /> : (
        <View style={styles.catalogGrid}>
          {visibleCatalog.map((tool) => (
            <View key={tool.toolVersionId} style={styles.toolCard}>
              <View style={[styles.toolIcon, { backgroundColor: theme.faint }]}><Ionicons name={libraryMobileIcon(tool.definition.code, tool.definition.name)} size={20} color={theme.strong} /></View>
              <Text style={styles.toolName}>{tool.definition.name}</Text>
              <Text numberOfLines={2} style={styles.toolDescription}>{tool.definition.description}</Text>
              <Text style={[styles.toolDuration, { color: theme.strong }]}>{tool.definition.estimatedDuration}</Text>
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
              <View style={[styles.rowIcon, { backgroundColor: theme.faint }]}><Ionicons name="person-outline" size={18} color={theme.strong} /></View>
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
  search: { minHeight: 46, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radius.md, paddingHorizontal: spacing.md, color: colors.text },
  filters: { gap: spacing.sm, paddingVertical: spacing.sm, alignItems: "center" },
  filter: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface, minHeight: 39, justifyContent: "center" },
  filterSelected: {},
  filterText: { color: colors.text, fontSize: 12, fontWeight: "600" },
  filterTextSelected: { color: colors.textOnAction },
  count: { fontSize: 12, color: colors.textMuted, marginBottom: spacing.sm },
  summary: { flexDirection: "row", alignItems: "center", gap: spacing.sm, padding: spacing.md, borderRadius: radius.md },
  summaryIcon: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface },
  summaryCopy: { flex: 1 },
  summaryValue: { color: colors.text, fontSize: 22, fontWeight: "800" },
  summaryLabel: { color: colors.textMuted, fontSize: 12 },
  catalogGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  toolCard: { width: "48%", minHeight: 150, padding: spacing.md, gap: 6, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  toolIcon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  toolName: { color: colors.text, fontSize: 14, lineHeight: 18, fontWeight: "700" },
  toolDescription: { color: colors.textMuted, fontSize: 11, lineHeight: 16 },
  toolDuration: { fontSize: 11, fontWeight: "700", marginTop: "auto" },
  list: { borderTopWidth: 1, borderTopColor: colors.border },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  rowIcon: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  copy: { flex: 1, gap: 2 },
  name: { color: colors.text, fontSize: 15, fontWeight: "700" },
  meta: { color: colors.textMuted, fontSize: 12 },
  pressed: { opacity: 0.7 },
});
