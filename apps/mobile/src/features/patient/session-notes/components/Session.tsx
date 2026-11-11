import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect } from "expo-router";
import { api, apiBinary } from "@/lib/api";
import type { SessionItem } from "@/lib/types";
import { PatientSpaceIdentityHeader } from "@/features/professional-space/components/PatientSpaceIdentityHeader";
import { RemoteAudio } from "@/shared/media/RemoteAudio";
import { SessionComposer } from "@/features/patient/session-notes/components/SessionComposer";
import { Button, ErrorText, Field, Skeleton, TextButton } from "@/shared/ui";
import { colors } from "@/theme/tokens";
import { uuidV7 } from "@/lib/id";
import { hapticSelection, hapticSuccess } from "@/lib/haptics";
import { useProfessionalSpace } from "@/providers/professional-space-provider";
import { useAuth } from "@/providers/auth-provider";

type SessionFilter = "ALL" | "RECENT" | "OLDER";
type SessionGroup = { key: string; label: string; items: SessionItem[] };

function startOfDay(value: Date) {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
}

function sessionDayKey(value: string) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "unknown";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function sessionDayLabel(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Sem data";
  const today = startOfDay(new Date());
  const day = startOfDay(date);
  if (day === today) return "HOJE";
  if (day === today - 86_400_000) return "ONTEM";
  return date.toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" }).toLocaleUpperCase("pt-BR");
}

function formatFullDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Data não disponível";
  return date.toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

// Não inferimos tema, categoria ou sentimento a partir do conteúdo clínico.
function snippet(value: string, max = 140) {
  const normalized = value.replace(/\s+/g, " ").trim();
  return normalized.length <= max ? normalized : `${normalized.slice(0, max).trimEnd()}…`;
}

function formatDuration(seconds: number | null) {
  const total = Math.max(0, Math.round(seconds ?? 0));
  const minutes = Math.floor(total / 60);
  const remaining = total % 60;
  return `${minutes}:${String(remaining).padStart(2, "0")}`;
}

function groupSessionItems(items: SessionItem[]): SessionGroup[] {
  const map = new Map<string, SessionGroup>();
  for (const item of items) {
    const key = sessionDayKey(item.authoredAt);
    const existing = map.get(key);
    if (existing) existing.items.push(item);
    else map.set(key, { key, label: sessionDayLabel(item.authoredAt), items: [item] });
  }
  return Array.from(map.values());
}

function SessionSkeleton() {
  return (
    <View style={styles.skeletonWrap}>
      <Skeleton height={72} />
      <Skeleton height={48} />
      <View style={styles.skeletonList}>
        <Skeleton height={86} />
        <Skeleton height={86} />
        <Skeleton height={86} />
      </View>
    </View>
  );
}

export default function SessionItemsScreen() {
  const { palette } = useProfessionalSpace();
  const { user } = useAuth();
  const requestSerial = useRef(0);
  const textCreateRef = useRef<{
    content: string;
    authoredAt: string;
    clientGeneratedId: string;
    operationId: string;
  } | null>(null);

  const [items, setItems] = useState<SessionItem[]>([]);
  const [canCreateAudio, setCanCreateAudio] = useState(false);
  const [content, setContent] = useState("");
  const [composerOpen, setComposerOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState("");
  const [editingText, setEditingText] = useState("");
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [filter, setFilter] = useState<SessionFilter>("ALL");
  const [detailId, setDetailId] = useState<string | null>(null);
  const [audioExpandedId, setAudioExpandedId] = useState<string | null>(null);

  const visibleItems = useMemo(() => {
    const cutoff = startOfDay(new Date()) - 6 * 86_400_000;
    const normalized = query.trim().toLocaleLowerCase("pt-BR");
    const selected = items.filter((item) => {
      const day = startOfDay(new Date(item.authoredAt));
      if (filter === "RECENT" && day < cutoff) return false;
      if (filter === "OLDER" && day >= cutoff) return false;
      if (!normalized) return true;
      const body = item.type === "AUDIO" ? "áudio gravado" : item.content ?? "";
      return body.toLocaleLowerCase("pt-BR").includes(normalized);
    });
    return selected.sort((a, b) => new Date(b.authoredAt).getTime() - new Date(a.authoredAt).getTime());
  }, [items, query, filter]);
  const groups = useMemo(() => groupSessionItems(visibleItems), [visibleItems]);
  const selectedItem = items.find((item) => item.id === detailId) ?? null;
  // O player atual recebe bytes e nunca a URL diretamente.
  // A URL assinada temporária é obtida pela API autenticada e consumida em memória.
  const loadAudioBytes = (id: string) => async (): Promise<ArrayBuffer> => {
    const { url } = await api<{ url: string }>(`/session-items/${id}/audio-url`, { method: "POST" });
    if (!url.startsWith("https://") && !(__DEV__ && url.startsWith("http://"))) {
      throw new Error("INVALID_AUDIO_URL");
    }
    const response = await fetch(url, { method: "GET" });
    if (!response.ok) throw new Error("AUDIO_UNAVAILABLE");
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength === 0 || bytes.byteLength > 12 * 1024 * 1024) {
      throw new Error("INVALID_AUDIO_SIZE");
    }
    return bytes;
  };

  const load = useCallback(async () => {
    const serial = ++requestSerial.current;
    setLoading(true);
    setError("");
    setCanCreateAudio(false); // Deny by default until server capability is verified.
    try {
      const [rows, capabilities] = await Promise.all([
        api<SessionItem[]>("/session-items?limit=100"),
        api<{ canCreateAudio: boolean }>("/session-items/capabilities").catch(() => ({ canCreateAudio: false })),
      ]);
      if (serial !== requestSerial.current) return;
      setItems(rows);
      setCanCreateAudio(capabilities.canCreateAudio === true);
    } catch {
      if (serial !== requestSerial.current) return;
      // Falhas de sessão/autorização não devem manter em tela conteúdo de uma consulta anterior.
      setItems([]);
      setDetailId(null);
      setAudioExpandedId(null);
      setError("Não foi possível carregar seus assuntos. Confira sua conexão e tente novamente.");
    } finally {
      if (serial === requestSerial.current) setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
      return () => {
        // Reduz exposição de conteúdo sensível ao alternar contas ou telas.
        requestSerial.current += 1;
        setItems([]);
        setQuery("");
        setSearchOpen(false);
        setDetailId(null);
        setAudioExpandedId(null);
        setSuccess("");
        setError("");
        setContent("");
        setEditingText("");
        setEditingId("");
        setComposerOpen(false);
        setCanCreateAudio(false);
        setLoading(true);
        textCreateRef.current = null;
      };
    }, [load, user?.id]),
  );

  useEffect(() => {
    if (!success) return;

    const timer = setTimeout(() => setSuccess(""), 2800);
    return () => clearTimeout(timer);
  }, [success]);

  function openComposer() {
    hapticSelection();
    setSuccess("");
    setError("");
    setComposerOpen(true);
  }

  function closeComposer() {
    setComposerOpen(false);
    setContent("");
    textCreateRef.current = null;
  }

  async function add() {
    if (!content.trim()) return;

    setSaving(true);
    setError("");
    setSuccess("");

    try {
      const value = content.trim();

      if (!textCreateRef.current || textCreateRef.current.content !== value) {
        textCreateRef.current = {
          content: value,
          authoredAt: new Date().toISOString(),
          clientGeneratedId: uuidV7(),
          operationId: uuidV7(),
        };
      }

      await api("/session-items", {
        method: "POST",
        body: JSON.stringify(textCreateRef.current),
      });

      textCreateRef.current = null;
      setContent("");
      setComposerOpen(false);
      await load();
      hapticSuccess();
      setSuccess("Assunto salvo para a próxima sessão.");
    } catch {
      setError("Não foi possível salvar agora. Tente novamente.");
    } finally {
      setSaving(false);
    }
  }

  async function uploadAudio(wav: ArrayBuffer) {
    setError("");
    setSuccess("");

    const authoredAt = new Date().toISOString();
    const clientGeneratedId = uuidV7();
    const operationId = uuidV7();

    await apiBinary(
      `/session-items/audio?authoredAt=${encodeURIComponent(authoredAt)}&clientGeneratedId=${clientGeneratedId}&operationId=${operationId}`,
      wav,
      "audio/wav",
    );

    setComposerOpen(false);
    await load();
    setSuccess("Áudio salvo para a próxima sessão.");
  }

  function startEdit(item: SessionItem) {
    if (item.type !== "TEXT") return;
    hapticSelection();
    setEditingId(item.id);
    setEditingText(item.content ?? "");
    setSuccess("");
  }

  function cancelEdit() {
    setEditingId("");
    setEditingText("");
  }

  async function update(item: SessionItem) {
    if (!editingText.trim()) return;

    setBusyId(item.id);
    setError("");
    setSuccess("");

    try {
      await api(`/session-items/${item.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          content: editingText.trim(),
          expectedVersion: item.version,
          operationId: uuidV7(),
        }),
      });

      cancelEdit();
      await load();
      hapticSuccess();
      setSuccess("Alterações salvas.");
    } catch {
      setError("Não foi possível salvar as alterações. Tente novamente.");
    } finally {
      setBusyId("");
    }
  }

  function showItemActions(item: SessionItem) {
    if (busyId === item.id) return;

    hapticSelection();

    Alert.alert("Opções", undefined, [
      ...(item.type === "TEXT"
        ? [{ text: "Editar", onPress: () => startEdit(item) }]
        : []),
      {
        text: "Excluir",
        style: "destructive" as const,
        onPress: () => confirmRemove(item),
      },
      { text: "Cancelar", style: "cancel" as const },
    ]);
  }

  function confirmRemove(item: SessionItem) {
    Alert.alert(
      "Excluir este assunto?",
      "Ele será removido da sua lista para a próxima sessão.",
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Excluir",
          style: "destructive",
          onPress: () => void remove(item),
        },
      ],
    );
  }

  async function remove(item: SessionItem) {
    setBusyId(item.id);
    setError("");
    setSuccess("");

    try {
      await api<void>(
        `/session-items/${item.id}?expectedVersion=${item.version}&operationId=${uuidV7()}`,
        { method: "DELETE" },
      );

      setItems((current) => current.filter((row) => row.id !== item.id));
      if (detailId === item.id) setDetailId(null);
      hapticSuccess();
      setSuccess("O assunto foi excluído.");
    } catch {
      setError("Não foi possível excluir agora. Tente novamente.");
    } finally {
      setBusyId("");
    }
  }

  return (
    // A barra de abas já incorpora o inset inferior. Não reservar essa área novamente:
    // no Android, a duplicação criava uma faixa vazia que interrompia a lista de assuntos.
    <SafeAreaView style={styles.safe} edges={["top", "left", "right"]}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.page}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
          showsVerticalScrollIndicator={false}
        >
          <PatientSpaceIdentityHeader />

      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.pageTitle}>Para a próxima sessão</Text>
        <Text style={styles.pageSubtitle}>
          Organize os assuntos que você quer lembrar de conversar na terapia.
        </Text>
      </View>

      <View style={[styles.shareNotice, { backgroundColor: palette.faint, borderColor: palette.border }]}>
        <View style={[styles.noticeIcon, { backgroundColor: palette.soft }]}>
          <Ionicons name="people-outline" size={21} color={palette.strong} />
        </View>
        <Text style={styles.shareText}>
          Os assuntos e áudios desta área são
          <Text style={styles.shareStrong}>compartilhados com o(a) profissional que você está vinculado(a),</Text>
          enquanto houver vínculo e autorização ativos. Não são notas privadas.
        </Text>
      </View>

      {success ? (
        <View accessibilityLiveRegion="polite" style={styles.successNotice}>
          <Ionicons name="checkmark-circle-outline" size={18} color={colors.positive} />
          <Text style={styles.successText}>{success}</Text>
        </View>
      ) : null}

      {error ? (
        <View style={styles.errorWrap}>
          <ErrorText message={error} />
          <TextButton accentColor={palette.strong} onPress={() => void load()}>Tentar novamente</TextButton>
        </View>
      ) : null}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Adicionar assunto compartilhado com o(a) profissional"
        onPress={openComposer}
        style={({ pressed }) => [styles.addButton, { backgroundColor: palette.strong }, pressed && styles.pressed]}
      >
        <Ionicons name="add" size={23} color={colors.textOnAction} />
        <Text style={styles.addButtonText}>Adicionar assunto</Text>
      </Pressable>

      {!loading && items.length > 0 ? (
        <>
          <View style={styles.filtersRow}>
            <View style={styles.filterChips}>
              {([
                ["ALL", "Todos"],
                ["RECENT", "Recentes"],
                ["OLDER", "Mais antigos"],
              ] as const).map(([key, label]) => (
                <Pressable
                  key={key}
                  accessibilityRole="button"
                  accessibilityState={{ selected: filter === key }}
                  onPress={() => { hapticSelection(); setFilter(key); }}
                  style={[styles.filterChip, { borderColor: palette.border }, filter === key && { backgroundColor: palette.strong, borderColor: palette.strong }]}
                >
                  <Text style={[styles.filterChipText, filter === key && styles.filterChipSelected]}>{label}</Text>
                </Pressable>
              ))}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={searchOpen ? "Fechar busca" : "Buscar assuntos no dispositivo"}
              onPress={() => { setSearchOpen(!searchOpen); setQuery(""); }}
              style={[styles.searchButton, { borderColor: palette.border }]}
            >
              <Ionicons name={searchOpen ? "close" : "search-outline"} size={20} color={palette.strong} />
            </Pressable>
          </View>
          {searchOpen ? (
            <View style={[styles.searchBox, { borderColor: palette.border }]}>
              <Ionicons name="search-outline" size={19} color={colors.textMuted} />
              <TextInput
                accessibilityLabel="Buscar nos assuntos deste dispositivo"
                placeholder="Buscar nos seus assuntos…"
                placeholderTextColor={colors.textMuted}
                value={query}
                onChangeText={setQuery}
                autoCorrect={false}
                autoCapitalize="none"
                autoComplete="off"
                importantForAutofill="no"
                style={styles.searchInput}
              />
            </View>
          ) : null}
        </>
      ) : null}

      {loading ? (
        <SessionSkeleton />
      ) : error && items.length === 0 ? null : items.length === 0 ? (
        <View style={styles.empty}>
          <View style={[styles.emptyIcon, { backgroundColor: palette.soft }]}><Ionicons name="document-text-outline" size={25} color={palette.strong} /></View>
          <Text style={styles.emptyTitle}>Nenhum assunto registrado</Text>
          <Text style={styles.emptyText}>Quando quiser conversar sobre algo na terapia, registre aqui. O assunto será compartilhado com o(a) profissional que você está vinculado(a).</Text>
          {!composerOpen && <Button compact accentColor={palette.strong} onPress={openComposer}>Adicionar assunto</Button>}
        </View>
      ) : groups.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>Nenhum assunto encontrado</Text>
          <Text style={styles.emptyText}>Experimente outro período ou termo de busca.</Text>
          <TextButton accentColor={palette.strong} onPress={() => { setQuery(""); setFilter("ALL"); }}>Limpar filtros</TextButton>
        </View>
      ) : (
        <View style={styles.groups}>
          {groups.map((group) => (
            <View key={group.key} style={styles.group}>
              <View style={styles.groupHeader}>
                <Text style={styles.groupTitle}>{group.label}</Text>
                <Text style={styles.groupCount}>{group.items.length} {group.items.length === 1 ? "ASSUNTO" : "ASSUNTOS"}</Text>
              </View>
              <View style={[styles.list, { borderColor: palette.border }]}>
                {group.items.map((item, index) => {
                  const isEditing = editingId === item.id;
                  const isBusy = busyId === item.id;
                  const body = item.content?.trim() ?? "";
                  return (
                    <View key={item.id} style={[styles.item, index !== group.items.length - 1 && styles.itemDivider]}>
                      <View style={styles.itemTop}>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={item.type === "AUDIO" ? "Abrir registro de áudio" : "Abrir assunto da sessão"}
                          onPress={() => { hapticSelection(); setDetailId(item.id); }}
                          style={({ pressed }) => [styles.itemMain, pressed && styles.itemPressed]}
                        >
                          <View style={[styles.itemIcon, { backgroundColor: palette.soft }]}>
                            <Ionicons name={item.type === "AUDIO" ? "mic-outline" : "document-text-outline"} size={21} color={palette.strong} />
                          </View>
                          <View style={styles.itemCopy}>
                            <Text numberOfLines={2} style={styles.itemContent}>
                              {item.type === "AUDIO" ? "Áudio para a sessão" : snippet(body, 90) || "Assunto sem texto"}
                            </Text>
                            <Text style={styles.itemMeta}>{formatFullDate(item.authoredAt)}</Text>
                            {item.type === "AUDIO" ? (
                              <Text style={[styles.audioDuration, { color: palette.strong }]}>Gravação · {formatDuration(item.durationSeconds)}</Text>
                            ) : null}
                          </View>
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Mais opções para o assunto"
                          hitSlop={8}
                          disabled={isBusy}
                          onPress={() => showItemActions(item)}
                          style={({ pressed }) => [styles.moreButton, pressed && styles.pressed, isBusy && styles.disabled]}
                        >
                          <Ionicons name="ellipsis-horizontal" size={22} color={palette.strong} />
                        </Pressable>
                      </View>
                      {isEditing ? (
                        <View style={styles.editWrap}>
                          <Field
                            label="Editar assunto compartilhado"
                            value={editingText}
                            onChangeText={setEditingText}
                            multiline
                            maxLength={10000}
                            autoComplete="off"
                            autoCorrect={false}
                            importantForAutofill="no"
                            style={styles.editArea}
                          />
                          <View style={styles.editActions}>
                            <Button compact accentColor={palette.strong} disabled={isBusy || !editingText.trim()} onPress={() => void update(item)}>{isBusy ? "Salvando…" : "Salvar alterações"}</Button>
                            <TextButton accentColor={palette.strong} onPress={cancelEdit}>Cancelar</TextButton>
                          </View>
                        </View>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            </View>
          ))}
        </View>
      )}

      {composerOpen ? (
        <SessionComposer
          palette={palette}
          content={content}
          saving={saving}
          error={error}
          canCreateAudio={canCreateAudio}
          onChangeContent={(value) => {
            setContent(value);
            if (textCreateRef.current?.content !== value.trim()) textCreateRef.current = null;
          }}
          onSave={add}
          onClose={closeComposer}
          onAudioReady={uploadAudio}
        />
      ) : null}

      <Modal visible={selectedItem !== null} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => { setDetailId(null); setAudioExpandedId(null); }}>
        <SafeAreaView style={styles.modalSafe}>
          <View style={styles.modalHeader}>
            <Pressable accessibilityRole="button" accessibilityLabel="Voltar à sessão" onPress={() => { setDetailId(null); setAudioExpandedId(null); }} style={[styles.modalBack, { backgroundColor: palette.faint }]}>
              <Ionicons name="arrow-back" size={22} color={palette.strong} />
            </Pressable>
            <Text style={styles.modalHeaderTitle}>Assunto da sessão</Text>
            {selectedItem ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Opções do assunto" onPress={() => { if (selectedItem) showItemActions(selectedItem); }} style={styles.modalBack}>
                <Ionicons name="ellipsis-horizontal" size={22} color={palette.strong} />
              </Pressable>
            ) : null}
          </View>
          {selectedItem ? (
            <ScrollView contentContainerStyle={styles.modalContent} keyboardShouldPersistTaps="handled">
              <View style={[styles.modalIcon, { backgroundColor: palette.soft }]}><Ionicons name={selectedItem.type === "AUDIO" ? "mic-outline" : "document-text-outline"} size={31} color={palette.strong} /></View>
              <Text style={styles.modalTitle}>{selectedItem.type === "AUDIO" ? "Áudio para a próxima sessão" : "Para falar na próxima sessão"}</Text>
              <Text style={styles.modalDate}>{formatFullDate(selectedItem.authoredAt)}</Text>
              <View style={styles.modalDivider} />
              {selectedItem.type === "TEXT" ? (
                editingId === selectedItem.id ? (
                  <View style={styles.editWrap}>
                    <Field
                      label="Editar assunto compartilhado"
                      value={editingText}
                      onChangeText={setEditingText}
                      multiline
                      maxLength={10000}
                      autoComplete="off"
                      autoCorrect={false}
                      importantForAutofill="no"
                      style={styles.editArea}
                    />
                    <View style={styles.editActions}>
                      <Button compact accentColor={palette.strong} disabled={busyId === selectedItem.id || !editingText.trim()} onPress={() => void update(selectedItem)}>
                        {busyId === selectedItem.id ? "Salvando…" : "Salvar alterações"}
                      </Button>
                      <TextButton accentColor={palette.strong} onPress={cancelEdit}>Cancelar</TextButton>
                    </View>
                  </View>
                ) : <Text selectable={false} style={styles.modalBody}>{selectedItem.content}</Text>
              ) : (
                <>
                  <Text style={styles.modalBody}>Gravação de {formatDuration(selectedItem.durationSeconds)}.</Text>
                  {audioExpandedId === selectedItem.id ? (
                    <RemoteAudio getAudio={loadAudioBytes(selectedItem.id)} palette={palette} />
                  ) : (
                    <Button accentColor={palette.strong} onPress={() => setAudioExpandedId(selectedItem.id)}>Reproduzir áudio</Button>
                  )}
                </>
              )}
              <View style={[styles.detailShared, { backgroundColor: palette.faint }]}><Ionicons name="people-outline" size={18} color={palette.strong} /><Text style={styles.detailSharedText}>Compartilhado com sua psicóloga vinculada, conforme as autorizações do sistema.</Text></View>
              {selectedItem.type === "TEXT" && editingId !== selectedItem.id ? (
                <Pressable accessibilityRole="button" onPress={() => { if (selectedItem) startEdit(selectedItem); }} style={styles.modalAction}>
                  <Ionicons name="create-outline" size={20} color={palette.strong} /><Text style={[styles.modalActionText, { color: palette.strong }]}>Editar assunto</Text>
                </Pressable>
              ) : null}
              <Pressable accessibilityRole="button" onPress={() => { if (selectedItem) confirmRemove(selectedItem); }} style={styles.modalAction}>
                <Ionicons name="trash-outline" size={20} color={colors.danger ?? "#A83C42"} /><Text style={[styles.modalActionText, { color: colors.danger ?? "#A83C42" }]}>Excluir assunto</Text>
              </Pressable>
            </ScrollView>
          ) : null}
        </SafeAreaView>
      </Modal>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const editorialFont = Platform.select({ android: "serif", ios: "Georgia", default: "serif" });

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  // Espaçamento da tela compatível com Histórico; a última nota continua
  // dentro da área rolável, inclusive com a barra de abas e teclado ativos.
  page: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 14, paddingBottom: 38, gap: 16 },
  header: { gap: 8, paddingTop: 9 },
  pageTitle: { fontFamily: editorialFont, fontSize: 31, fontWeight: "700", letterSpacing: -0.8, lineHeight: 39, color: colors.text },
  pageSubtitle: { color: colors.textMuted, fontSize: 15, lineHeight: 23 },
  shareNotice: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderWidth: 1, borderRadius: 19 },
  noticeIcon: { width: 41, height: 41, borderRadius: 15, justifyContent: "center", alignItems: "center" },
  shareText: { flex: 1, color: colors.textMuted, fontSize: 12, lineHeight: 18 },
  shareStrong: { fontWeight: "800", color: colors.text },
  successNotice: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: colors.primaryFaint, borderRadius: 12, padding: 12 },
  successText: { flex: 1, color: colors.positive, fontSize: 13, fontWeight: "600" },
  errorWrap: { gap: 8 },
  addButton: { borderRadius: 17, minHeight: 54, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 9 },
  addButtonText: { color: colors.textOnAction, fontWeight: "700", fontSize: 16 },
  composer: { gap: 13, backgroundColor: colors.surface, borderWidth: 1, borderRadius: 22, padding: 16 },
  composerHeader: { flexDirection: "row", alignItems: "flex-start", gap: 9 },
  composerTitleWrap: { flex: 1, gap: 5 },
  composerTitle: { color: colors.text, fontSize: 17, fontWeight: "700" },
  composerHint: { color: colors.textMuted, fontSize: 12, lineHeight: 18 },
  iconButton: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  textArea: { minHeight: 130, textAlignVertical: "top" },
  composerDivider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  filtersRow: { flexDirection: "row", alignItems: "center", gap: 9, paddingTop: 2 },
  filterChips: { flex: 1, flexDirection: "row", gap: 7, alignItems: "center" },
  filterChip: { flexGrow: 1, minHeight: 41, borderWidth: 1, paddingHorizontal: 8, borderRadius: 15, justifyContent: "center", alignItems: "center", backgroundColor: colors.surface },
  filterChipText: { fontSize: 12, fontWeight: "700", color: colors.textMuted },
  filterChipSelected: { color: colors.textOnAction },
  searchButton: { borderWidth: 1, backgroundColor: colors.surface, borderRadius: 14, width: 44, height: 43, alignItems: "center", justifyContent: "center" },
  searchBox: { flexDirection: "row", borderRadius: 16, borderWidth: 1, paddingHorizontal: 14, minHeight: 47, alignItems: "center", backgroundColor: colors.surface, gap: 9 },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: 7, color: colors.text },
  skeletonWrap: { gap: 10 },
  skeletonList: { gap: 10 },
  empty: { paddingHorizontal: 24, paddingVertical: 32, gap: 12, alignItems: "center", borderRadius: 22, backgroundColor: colors.surface },
  emptyIcon: { height: 55, width: 55, borderRadius: 18, justifyContent: "center", alignItems: "center" },
  emptyTitle: { color: colors.text, fontSize: 18, fontWeight: "800", textAlign: "center" },
  emptyText: { color: colors.textMuted, fontSize: 13, lineHeight: 20, textAlign: "center" },
  groups: { gap: 25, paddingBottom: 22 },
  group: { gap: 11 },
  groupHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 9 },
  groupTitle: { color: colors.textMuted, fontSize: 11, lineHeight: 15, letterSpacing: 1.4, fontWeight: "800", flex: 1 },
  groupCount: { color: colors.textMuted, fontSize: 10, fontWeight: "700", letterSpacing: .6 },
  list: { overflow: "hidden", backgroundColor: colors.surface, borderWidth: 1, borderRadius: 22 },
  item: { paddingHorizontal: 14, paddingVertical: 15, gap: 12 },
  itemDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  itemTop: { flexDirection: "row", alignItems: "flex-start", gap: 4 },
  itemMain: { flex: 1, flexDirection: "row", gap: 13, minWidth: 0, alignItems: "flex-start" },
  itemIcon: { width: 43, height: 43, borderRadius: 15, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  itemCopy: { flex: 1, gap: 6, paddingTop: 1 },
  itemPressed: { opacity: .77 },
  itemContent: { color: colors.text, fontFamily: editorialFont, fontSize: 17, lineHeight: 22, fontWeight: "700" },
  itemMeta: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
  moreButton: { width: 39, height: 39, alignItems: "center", justifyContent: "center", marginTop: 1 },
  audioDuration: { fontSize: 12, fontWeight: "600" },
  editWrap: { gap: 11, paddingTop: 6 },
  editArea: { minHeight: 110, textAlignVertical: "top" },
  editActions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 },
  pressed: { opacity: .8 },
  disabled: { opacity: .4 },
  modalSafe: { flex: 1, backgroundColor: "#FBFAFA" },
  modalHeader: { minHeight: 67, paddingHorizontal: 19, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth },
  modalBack: { width: 41, height: 41, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  modalHeaderTitle: { fontWeight: "700", color: colors.text, fontSize: 14 },
  modalContent: { paddingHorizontal: 24, paddingTop: 26, gap: 17 },
  modalIcon: { width: 65, height: 65, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  modalTitle: { fontFamily: editorialFont, fontSize: 26, fontWeight: "700", color: colors.text, lineHeight: 33 },
  modalDate: { color: colors.textMuted, fontSize: 14 },
  modalDivider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  modalBody: { color: colors.text, fontSize: 16, lineHeight: 26, paddingVertical: 4 },
  detailShared: { padding: 13, flexDirection: "row", borderRadius: 16, alignItems: "flex-start", gap: 10 },
  detailSharedText: { flex: 1, color: colors.textMuted, fontSize: 12, lineHeight: 18 },
  modalAction: { minHeight: 42, flexDirection: "row", alignItems: "center", gap: 11 },
  modalActionText: { fontSize: 14, fontWeight: "700" },
});
