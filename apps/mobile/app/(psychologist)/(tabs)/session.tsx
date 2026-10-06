import { useCallback, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect, useRouter } from "expo-router";
import { api } from "@/lib/api";
import type { PatientSummary } from "@/lib/types";
import { Empty, ErrorText, Loading, Screen, Subtitle, Title } from "@/components/ui";
import { colors, radius, spacing } from "@/theme/tokens";

export default function ProfessionalSessionScreen() {
  const router = useRouter();
  const [patients, setPatients] = useState<PatientSummary[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { setPatients(await api<PatientSummary[]>("/psychologist/patients?limit=100&offset=0")); }
    catch (e) { setError(e instanceof Error ? e.message : "Não foi possível carregar seus pacientes."); }
    finally { setLoading(false); }
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));
  const filtered = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase("pt-BR");
    return normalized ? patients.filter((patient) => patient.displayName.toLocaleLowerCase("pt-BR").includes(normalized)) : patients;
  }, [patients, query]);

  if (loading) return <Loading />;

  return (
    <Screen>
      <View style={styles.hero}>
        <View style={styles.heroIcon}><Ionicons name="chatbubble-ellipses" size={22} color={colors.primary} /></View>
        <View style={styles.heroCopy}><Title>Sessão</Title><Subtitle>Uma visão focada para consultar o que importa durante o atendimento.</Subtitle></View>
      </View>
      {error ? <ErrorText message={error} /> : null}

      <View style={styles.searchBox}>
        <Ionicons name="search-outline" size={19} color={colors.textMuted} />
        <TextInput value={query} onChangeText={setQuery} placeholder="Buscar paciente" placeholderTextColor={colors.textSubtle} style={styles.searchInput} />
      </View>

      <Text style={styles.sectionTitle}>Iniciar modo sessão</Text>
      {patients.length === 0 ? (
        <Empty title="Nenhum vínculo ativo" description="Quando houver pacientes vinculados, você poderá abrir o acompanhamento por aqui." />
      ) : filtered.length === 0 ? (
        <Empty title="Nenhum resultado" description="Tente buscar por outro nome." />
      ) : (
        <View style={styles.list}>
          {filtered.map((patient) => (
            <Pressable
              key={patient.id}
              onPress={() => router.push({ pathname: "/patients/[id]", params: { id: patient.id, mode: "session" } })}
              style={({ pressed }) => [styles.card, pressed && styles.pressed]}
            >
              <View style={styles.avatar}><Text style={styles.avatarText}>{patient.displayName.slice(0, 1).toUpperCase()}</Text></View>
              <View style={styles.copy}><Text style={styles.name}>{patient.displayName}</Text><Text style={styles.meta}>Registros, assuntos para sessão, indicadores e ferramentas</Text></View>
              <View style={styles.play}><Ionicons name="arrow-forward" size={18} color={colors.primary} /></View>
            </Pressable>
          ))}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm },
  heroIcon: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center", backgroundColor: colors.primaryFaint, marginTop: 2 },
  heroCopy: { flex: 1, gap: spacing.xs },
  searchBox: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: spacing.sm, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface, paddingHorizontal: 14 },
  searchInput: { flex: 1, color: colors.text, fontSize: 15, paddingVertical: 10 },
  sectionTitle: { color: colors.text, fontSize: 17, fontWeight: "700" },
  list: { gap: spacing.sm },
  card: { minHeight: 76, flexDirection: "row", alignItems: "center", gap: spacing.sm, padding: spacing.md, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface },
  avatar: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center", backgroundColor: colors.primaryFaint },
  avatarText: { color: colors.primary, fontSize: 15, fontWeight: "800" },
  copy: { flex: 1, gap: 3 },
  name: { color: colors.text, fontSize: 15, fontWeight: "700" },
  meta: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
  play: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: colors.primaryFaint },
  pressed: { opacity: 0.7 },
});
