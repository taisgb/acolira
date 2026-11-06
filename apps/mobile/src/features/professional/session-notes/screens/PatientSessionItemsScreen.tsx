import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { api, apiAudioBytes } from "@/lib/api";
import { dateTime } from "@/features/professional/model/psychologist";
import type { SessionItem } from "@/lib/types";
import { RemoteAudio } from "@/shared/media/RemoteAudio";
import { Empty, ErrorText, Loading, Screen, Subtitle, Title } from "@/shared/ui";
import { colors, radius, spacing } from "@/theme/tokens";

export default function PatientSessionItems() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [items, setItems] = useState<SessionItem[]>([]);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const limit = 20;

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true); setError("");
    try { setItems(await api<SessionItem[]>(`/psychologist/patients/${id}/session-items?limit=${limit}&offset=${offset}`)); }
    catch (e) { setError(e instanceof Error ? e.message : "Não foi possível carregar os itens."); }
    finally { setLoading(false); }
  }, [id, offset]);

  useEffect(() => { void load(); }, [load]);
  if (loading) return <Loading />;

  return (
    <Screen>
      <Pressable onPress={() => router.back()} style={styles.back}><Ionicons name="chevron-back" size={18} color={colors.primary} /><Text style={styles.backText}>Acompanhamento</Text></Pressable>
      <Title>Para falar na sessão</Title>
      <Subtitle>Conteúdo compartilhado pelo paciente enquanto houver vínculo ativo.</Subtitle>
      {error ? <ErrorText message={error} /> : null}

      {items.length === 0 ? <Empty title="Nenhum item disponível" description="Os assuntos compartilhados para a próxima sessão aparecerão aqui." /> : (
        <View style={styles.list}>
          {items.map((item) => (
            <View key={item.id} style={styles.card}>
              <View style={styles.cardHeader}>
                <View style={styles.icon}><Ionicons name={item.type === "AUDIO" ? "mic-outline" : "document-text-outline"} size={19} color={colors.primary} /></View>
                <View style={styles.headerCopy}><Text style={styles.type}>{item.type === "TEXT" ? "Anotação" : `Áudio · ${Math.ceil(item.durationSeconds ?? 0)}s`}</Text><Text style={styles.date}>{dateTime(item.authoredAt)}</Text></View>
              </View>
              {item.content ? <Text style={styles.content}>{item.content}</Text> : null}
              {item.type === "AUDIO" ? <RemoteAudio getAudio={() => apiAudioBytes(`/psychologist/patients/${id}/session-items/${item.id}/audio`)} /> : null}
            </View>
          ))}
        </View>
      )}

      <View style={styles.pagination}>
        <Pressable disabled={offset === 0} onPress={() => setOffset(Math.max(0, offset - limit))} style={({ pressed }) => [styles.pageButton, offset === 0 && styles.disabled, pressed && styles.pressed]}><Ionicons name="chevron-back" size={17} color={colors.primary} /><Text style={styles.pageText}>Anterior</Text></Pressable>
        <Text style={styles.pageNumber}>Página {Math.floor(offset / limit) + 1}</Text>
        <Pressable disabled={items.length < limit} onPress={() => setOffset(offset + limit)} style={({ pressed }) => [styles.pageButton, items.length < limit && styles.disabled, pressed && styles.pressed]}><Text style={styles.pageText}>Próxima</Text><Ionicons name="chevron-forward" size={17} color={colors.primary} /></Pressable>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 2, minHeight: 34 },
  backText: { color: colors.primary, fontSize: 13, fontWeight: "700" },
  list: { gap: spacing.sm },
  card: { padding: spacing.md, gap: spacing.sm, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  icon: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: colors.primaryFaint },
  headerCopy: { flex: 1, gap: 2 },
  type: { color: colors.text, fontSize: 14, fontWeight: "700" },
  date: { color: colors.textSubtle, fontSize: 11 },
  content: { color: colors.text, fontSize: 14, lineHeight: 21 },
  pagination: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm, paddingTop: spacing.sm },
  pageButton: { minHeight: 38, flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: spacing.sm, borderRadius: radius.sm, backgroundColor: colors.primaryFaint },
  pageText: { color: colors.primary, fontSize: 12, fontWeight: "700" },
  pageNumber: { color: colors.textMuted, fontSize: 11 },
  disabled: { opacity: 0.35 },
  pressed: { opacity: 0.7 },
});
