import { useMemo, useState, type ComponentProps } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useAuth } from "@/providers/auth-provider";
import { Screen } from "@/shared/ui";
import { colors, radius, spacing } from "@/theme/tokens";
import { filterHelpGroups, helpCatalog, type HelpRole } from "../content/catalog";

type Rating = "YES" | "NO";
type Props = { accentColor?: string };

export default function HelpCenterScreen({ accentColor = colors.primary }: Props) {
  const { user } = useAuth();
  const role: HelpRole = user?.role === "PSYCHOLOGIST" ? "PSYCHOLOGIST" : "PATIENT";
  const [query, setQuery] = useState("");
  const [openItem, setOpenItem] = useState<string | null>(null);
  const [ratings, setRatings] = useState<Record<string, Rating>>({});
  const groups = useMemo(() => filterHelpGroups(helpCatalog[role], query), [role, query]);
  const count = groups.reduce((sum, group) => sum + group.items.length, 0);

  const openSupport = (category?: string) => {
    const route = role === "PATIENT" ? "/(patient)/help/support" : "/(psychologist)/help/support";
    router.push((category ? `${route}?category=${encodeURIComponent(category)}` : route) as never);
  };

  return (
    <Screen>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Voltar" hitSlop={8} onPress={() => router.back()} style={styles.back}>
          <Ionicons name="arrow-back" color={colors.text} size={23} />
        </Pressable>
        <Text style={styles.headerTitle} accessibilityRole="header">Central de Ajuda</Text>
      </View>

      <View style={styles.intro}>
        <View style={[styles.introMark, { backgroundColor: `${accentColor}13` }]}>
          <Ionicons name="chatbubbles-outline" color={accentColor} size={24} />
        </View>
        <Text style={styles.headline} accessibilityRole="header">Como podemos ajudar?</Text>
        <Text style={styles.subtitle}>Encontre respostas para as dúvidas mais comuns sobre o Acolira.</Text>
      </View>

      <View style={styles.searchWrap}>
        <Ionicons name="search-outline" size={19} color={colors.textMuted} />
        <TextInput
          value={query}
          onChangeText={value => { setQuery(value); setOpenItem(null); }}
          placeholder="Buscar uma dúvida..."
          placeholderTextColor={colors.textSubtle}
          accessibilityLabel="Buscar perguntas frequentes"
          returnKeyType="search"
          autoCorrect={false}
          style={styles.searchInput}
        />
        {query.length > 0 ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Limpar busca" onPress={() => setQuery("")} hitSlop={10}>
            <Ionicons name="close-circle" size={20} color={colors.textSubtle} />
          </Pressable>
        ) : null}
      </View>

      <View style={styles.sectionHeading}>
        <Text style={styles.sectionTitle} accessibilityRole="header">Perguntas frequentes</Text>
        <Text style={styles.counter}>{count} {count === 1 ? "resposta" : "respostas"}</Text>
      </View>

      {groups.length === 0 ? (
        <View style={styles.empty}>
          <Ionicons name="search-outline" color={accentColor} size={28} />
          <Text style={styles.emptyTitle}>Nenhuma pergunta encontrada</Text>
          <Text style={styles.emptyCopy}>Tente outras palavras ou envie sua dúvida para o suporte.</Text>
          <Pressable accessibilityRole="button" onPress={() => setQuery("") } style={styles.textAction}>
            <Text style={[styles.actionText, { color: accentColor }]}>Limpar busca</Text>
          </Pressable>
        </View>
      ) : groups.map(group => (
        <View key={group.id} style={styles.group}>
          <View style={styles.groupTitleRow}>
            <Ionicons name={group.icon as ComponentProps<typeof Ionicons>["name"]} size={18} color={accentColor} />
            <Text style={styles.groupTitle} accessibilityRole="header">{group.title}</Text>
          </View>
          {group.items.map(item => {
            const expanded = openItem === item.id;
            const rating = ratings[item.id];
            return (
              <View key={item.id} style={styles.questionOuter}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={item.question}
                  accessibilityState={{ expanded }}
                  onPress={() => setOpenItem(expanded ? null : item.id)}
                  style={({ pressed }) => [styles.question, pressed && styles.pressed]}
                >
                  <Text style={[styles.questionText, expanded && { color: accentColor }]}>{item.question}</Text>
                  <Ionicons name={expanded ? "chevron-up" : "chevron-down"} size={19} color={expanded ? accentColor : colors.textMuted} />
                </Pressable>
                {expanded ? (
                  <View style={styles.answer}>
                    <Text style={styles.answerText}>{item.answer}</Text>
                    <View style={styles.ratingBox}>
                      <Text style={styles.ratingLabel}>Esta resposta ajudou?</Text>
                      <View style={styles.ratingActions}>
                        <Pressable accessibilityRole="button" accessibilityLabel="Sim, esta resposta ajudou" accessibilityState={{ selected: rating === "YES" }} onPress={() => setRatings(v => ({ ...v, [item.id]: "YES" }))} style={[styles.vote, rating === "YES" && { borderColor: accentColor, backgroundColor: `${accentColor}12` }]}>
                          <Ionicons name="thumbs-up-outline" size={16} color={rating === "YES" ? accentColor : colors.textMuted} />
                          <Text style={styles.voteText}>Sim</Text>
                        </Pressable>
                        <Pressable accessibilityRole="button" accessibilityLabel="Não, esta resposta não ajudou" accessibilityState={{ selected: rating === "NO" }} onPress={() => setRatings(v => ({ ...v, [item.id]: "NO" }))} style={[styles.vote, rating === "NO" && { borderColor: accentColor, backgroundColor: `${accentColor}12` }]}>
                          <Ionicons name="thumbs-down-outline" size={16} color={rating === "NO" ? accentColor : colors.textMuted} />
                          <Text style={styles.voteText}>Não</Text>
                        </Pressable>
                      </View>
                      {rating === "YES" ? <Text style={[styles.ratingThanks, { color: accentColor }]}>Obrigado pela avaliação.</Text> : null}
                      {rating === "NO" ? (
                        <Pressable accessibilityRole="button" onPress={() => openSupport(item.supportCategory)} style={styles.helpInline}>
                          <Text style={[styles.actionText, { color: accentColor }]}>Preciso de ajuda com este assunto</Text>
                          <Ionicons name="arrow-forward" size={16} color={accentColor} />
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      ))}

      <View style={styles.additional}>
        <View style={styles.additionalIcon}><Ionicons name="help-circle-outline" color={accentColor} size={25} /></View>
        <Text style={styles.additionalTitle}>Não encontrou sua resposta?</Text>
        <Text style={styles.additionalText}>Entre em contato com o suporte do Acolira.</Text>
        <Pressable accessibilityRole="button" onPress={() => openSupport()} style={({ pressed }) => [styles.primaryButton, { backgroundColor: accentColor }, pressed && { opacity: 0.85 }]}>
          <Text style={styles.primaryText}>Preciso de ajuda</Text>
          <Ionicons name="arrow-forward" size={18} color={colors.textOnAction} />
        </Pressable>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: 14, marginBottom: 22 },
  back: { width: 44, height: 44, borderRadius: 22, justifyContent: "center", alignItems: "center", backgroundColor: colors.surface },
  headerTitle: { color: colors.text, fontSize: 17, lineHeight: 25, fontWeight: "800" },
  intro: { gap: 10, marginBottom: 25 },
  introMark: { alignItems: "center", justifyContent: "center", width: 46, height: 46, borderRadius: 18, marginBottom: 2 },
  headline: { fontSize: 27, lineHeight: 34, fontWeight: "800", letterSpacing: -0.7, color: colors.text },
  subtitle: { fontSize: 14, lineHeight: 21, color: colors.textMuted },
  searchWrap: { flexDirection: "row", alignItems: "center", minHeight: 52, gap: 10, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 15, backgroundColor: colors.surface, marginBottom: 27 },
  searchInput: { flex: 1, minWidth: 0, fontSize: 15, lineHeight: 21, color: colors.text, paddingVertical: 8 },
  sectionHeading: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 16 },
  sectionTitle: { fontSize: 18, lineHeight: 24, fontWeight: "800", color: colors.text },
  counter: { fontSize: 12, color: colors.textMuted },
  group: { marginBottom: 24 },
  groupTitleRow: { flexDirection: "row", gap: 9, alignItems: "center", marginBottom: 9 },
  groupTitle: { fontSize: 14, lineHeight: 20, fontWeight: "800", color: colors.text },
  questionOuter: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  question: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingVertical: 16, minHeight: 54 },
  questionText: { color: colors.text, fontSize: 14, lineHeight: 21, fontWeight: "600", flex: 1 },
  pressed: { opacity: 0.65 },
  answer: { paddingBottom: 20, gap: 16 },
  answerText: { color: colors.textMuted, fontSize: 14, lineHeight: 23 },
  ratingBox: { paddingTop: 11, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, gap: 10 },
  ratingLabel: { color: colors.text, fontSize: 12, fontWeight: "700" },
  ratingActions: { flexDirection: "row", gap: 9 },
  vote: { minHeight: 42, minWidth: 85, borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  voteText: { color: colors.text, fontSize: 13, fontWeight: "600" },
  ratingThanks: { fontSize: 12 },
  helpInline: { minHeight: 42, flexDirection: "row", alignItems: "center", gap: 6 },
  actionText: { fontSize: 13, fontWeight: "700" },
  empty: { paddingVertical: 24, alignItems: "center", gap: 11 },
  emptyTitle: { color: colors.text, fontWeight: "800", fontSize: 16 },
  emptyCopy: { color: colors.textMuted, textAlign: "center", lineHeight: 20, fontSize: 13 },
  textAction: { minHeight: 42, justifyContent: "center" },
  additional: { marginTop: 9, marginBottom: 24, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: "center", gap: 10 },
  additionalIcon: { height: 42, width: 42, borderRadius: 21, alignItems: "center", justifyContent: "center", backgroundColor: colors.primaryFaint },
  additionalTitle: { color: colors.text, fontWeight: "800", fontSize: 17 },
  additionalText: { color: colors.textMuted, fontSize: 13, lineHeight: 20, textAlign: "center" },
  primaryButton: { minHeight: 48, borderRadius: radius.md, paddingHorizontal: 20, alignSelf: "stretch", flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 9, marginTop: 8 },
  primaryText: { color: colors.textOnAction, fontWeight: "800", fontSize: 14 },
});
