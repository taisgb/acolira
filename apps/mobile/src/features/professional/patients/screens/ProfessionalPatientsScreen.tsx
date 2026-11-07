import { useCallback, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect, useRouter } from "expo-router";
import { api } from "@/lib/api";
import { PatientPhotoAvatar } from "@/features/patient/profile/components/PatientPhotoAvatar";
import type { PatientSummary } from "@/lib/types";
import { Button, Empty, ErrorText, Loading, Screen, Subtitle, Title } from "@/shared/ui";
import { colors, radius, spacing } from "@/theme/tokens";

export default function PatientsScreen() {
  const router = useRouter();
  const [patients, setPatients] = useState<PatientSummary[]>([]);
  const [photoIds,setPhotoIds] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [items,visible] = await Promise.all([
        api<PatientSummary[]>("/psychologist/patients?limit=100&offset=0"),
        api<string[]>("/psychologist/patients/photo-ids").catch(()=>[]),
      ]);
      setPatients(items);
      setPhotoIds(new Set(visible));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível carregar.");
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));
  const filtered = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase("pt-BR");
    if (!normalized) return patients;
    return patients.filter((patient) => patient.displayName.toLocaleLowerCase("pt-BR").includes(normalized));
  }, [patients, query]);

  if (loading) return <Loading />;

  return (
    <Screen>
      <View style={styles.headerRow}>
        <View style={styles.headerCopy}>
          <Title>Pacientes</Title>
          <Subtitle>{patients.length ? `${patients.length} ${patients.length === 1 ? "vínculo ativo" : "vínculos ativos"}` : "Gerencie seus acompanhamentos pelo celular."}</Subtitle>
        </View>
        <Pressable accessibilityRole="button" onPress={() => router.push("/(psychologist)/(tabs)/invitations")} style={({ pressed }) => [styles.inviteButton, pressed && styles.pressed]}>
          <Ionicons name="person-add-outline" size={20} color={colors.primary} />
        </Pressable>
      </View>

      {error ? <ErrorText message={error} /> : null}

      <View style={styles.searchBox}>
        <Ionicons name="search-outline" size={19} color={colors.textMuted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Buscar paciente"
          placeholderTextColor={colors.textSubtle}
          style={styles.searchInput}
          autoCorrect={false}
          returnKeyType="search"
        />
        {query ? <Pressable onPress={() => setQuery("")} hitSlop={8}><Ionicons name="close-circle" size={18} color={colors.textSubtle} /></Pressable> : null}
      </View>

      <View style={styles.switcher}>
        <View style={[styles.switchItem, styles.switchActive]}><Ionicons name="people" size={16} color={colors.primary} /><Text style={styles.switchActiveText}>Pacientes</Text></View>
        <Pressable style={({ pressed }) => [styles.switchItem, pressed && styles.pressed]} onPress={() => router.push("/(psychologist)/(tabs)/invitations")}>
          <Ionicons name="mail-outline" size={16} color={colors.textMuted} /><Text style={styles.switchText}>Convites</Text>
        </Pressable>
      </View>

      {patients.length === 0 ? (
        <View style={styles.emptyWrap}>
          <Empty title="Nenhum paciente ativo" description="Envie um convite para iniciar um vínculo." />
          <Button compact onPress={() => router.push("/(psychologist)/(tabs)/invitations")}>Convidar paciente</Button>
        </View>
      ) : filtered.length === 0 ? (
        <Empty title="Nenhum resultado" description="Tente buscar por outro nome." />
      ) : (
        <View style={styles.list}>
          {filtered.map((patient) => (
            <Pressable
              key={patient.id}
              onPress={() => router.push({ pathname: "/patients/[id]", params: { id: patient.id } })}
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            >
              <PatientPhotoAvatar displayName={patient.displayName} size={44}
                path={`/psychologist/patients/${patient.id}/photo`}
                available={photoIds.has(patient.id)}/>
              <View style={styles.copy}>
                <Text style={styles.name}>{patient.displayName}</Text>
                <Text style={styles.meta}>Acompanhamento ativo</Text>
              </View>
              <View style={styles.openBadge}><Text style={styles.openBadgeText}>Abrir</Text><Ionicons name="chevron-forward" size={16} color={colors.primary} /></View>
            </Pressable>
          ))}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing.md },
  headerCopy: { flex: 1, gap: spacing.xs },
  inviteButton: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: colors.primaryFaint, marginTop: 2 },
  searchBox: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: spacing.sm, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface, paddingHorizontal: 14 },
  searchInput: { flex: 1, color: colors.text, fontSize: 15, paddingVertical: 10 },
  switcher: { flexDirection: "row", padding: 4, gap: 4, borderRadius: radius.pill, backgroundColor: colors.surfaceMuted },
  switchItem: { flex: 1, minHeight: 38, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, borderRadius: radius.pill },
  switchActive: { backgroundColor: colors.surface },
  switchText: { color: colors.textMuted, fontSize: 13, fontWeight: "700" },
  switchActiveText: { color: colors.primary, fontSize: 13, fontWeight: "800" },
  emptyWrap: { gap: spacing.md },
  list: { borderTopWidth: 1, borderTopColor: colors.border },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primaryFaint, alignItems: "center", justifyContent: "center" },
  avatarText: { color: colors.primary, fontWeight: "800", fontSize: 15 },
  copy: { flex: 1, gap: 2 },
  name: { color: colors.text, fontSize: 15, fontWeight: "700" },
  meta: { color: colors.textMuted, fontSize: 12 },
  openBadge: { flexDirection: "row", alignItems: "center", gap: 2 },
  openBadgeText: { color: colors.primary, fontSize: 12, fontWeight: "700" },
  pressed: { opacity: 0.68 },
});
