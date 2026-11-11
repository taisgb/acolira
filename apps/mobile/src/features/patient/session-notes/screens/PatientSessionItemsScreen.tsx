import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect } from "expo-router";
import { api, apiBinary } from "@/lib/api";
import type { Relationship, SessionItem } from "@/lib/types";
import { PatientSpaceIdentityHeader } from "@/features/professional-space/components/PatientSpaceIdentityHeader";
import { RemoteAudio } from "@/shared/media/RemoteAudio";
import { SessionComposer } from "@/features/patient/session-notes/components/SessionComposer";
import { Button, ErrorText, Field, Skeleton, TextButton } from "@/shared/ui";
import { colors } from "@/theme/tokens";
import { uuidV7 } from "@/lib/id";
import { hapticSelection, hapticSuccess } from "@/lib/haptics";
import { useProfessionalSpace } from "@/providers/professional-space-provider";
import { useAuth } from "@/providers/auth-provider";

type ConversationTab = "pending" | "done";
type SortDirection = "newest" | "oldest";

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
  const { palette, space } = useProfessionalSpace();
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
  const [relationshipStatus, setRelationshipStatus] = useState<"loading" | "active" | "none" | "error">("loading");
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
  const [conversationTab, setConversationTab] = useState<ConversationTab>("pending");
  const [sortDirection, setSortDirection] = useState<SortDirection>("newest");
  const [composerMode, setComposerMode] = useState<"TEXT" | "AUDIO">("TEXT");
  const [canManageDiscussion, setCanManageDiscussion] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [audioExpandedId, setAudioExpandedId] = useState<string | null>(null);

  const pendingCount = items.filter((item) => !item.discussedAt).length;
  const doneCount = items.filter((item) => Boolean(item.discussedAt)).length;
  const countSuffix = items.length === 100 ? "+" : "";
  const visibleItems = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase("pt-BR");
    return items
      .filter((item) => {
        if ((item.discussedAt ? "done" : "pending") !== conversationTab) return false;
        if (!normalized) return true;
        const body = item.type === "AUDIO" ? "áudio gravado" : item.content ?? "";
        return body.toLocaleLowerCase("pt-BR").includes(normalized);
      })
      .sort((a, b) => (sortDirection === "newest" ? -1 : 1) * (
        new Date(a.authoredAt).getTime() - new Date(b.authoredAt).getTime()
      ));
  }, [items, conversationTab, query, sortDirection]);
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
        api<{ canCreateAudio: boolean; canManageDiscussion?: boolean }>("/session-items/capabilities")
          .catch(() => ({ canCreateAudio: false, canManageDiscussion: false })),
      ]);
      if (serial !== requestSerial.current) return;
      setItems(rows);
      setCanCreateAudio(capabilities.canCreateAudio === true);
      setCanManageDiscussion(capabilities.canManageDiscussion === true);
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
        setCanManageDiscussion(false);
        setLoading(true);
        textCreateRef.current = null;
      };
    }, [load, user?.id]),
  );

  // Consulta o vínculo de forma independente da personalização visual/assinatura.
  // Em caso de falha não afirmamos que há compartilhamento.
  useFocusEffect(useCallback(() => {
    let current = true;
    setRelationshipStatus("loading");
    void api<Relationship[]>("/relationships?limit=100&offset=0")
      .then((relations) => {
        if (current) setRelationshipStatus(relations.some((relation) => relation.status === "ACTIVE") ? "active" : "none");
      })
      .catch(() => {
        if (current) setRelationshipStatus("error");
      });
    return () => { current = false; };
  }, [user?.id]));

  const recipientName = space?.professionalName?.trim() || "quem acompanha você em terapia";
  const sharingDescription = relationshipStatus === "active"
    ? `Seus registros ficam disponíveis para ${recipientName} enquanto houver vínculo ativo e autorização de acesso.`
    : relationshipStatus === "none"
      ? "Seus registros permanecem disponíveis para você. Não há vínculo profissional ativo para compartilhamento."
      : "A disponibilidade dos registros depende de vínculo ativo e autorização de acesso.";

  useEffect(() => {
    if (!success) return;

    const timer = setTimeout(() => setSuccess(""), 2800);
    return () => clearTimeout(timer);
  }, [success]);

  function openComposer(mode: "TEXT" | "AUDIO" = "TEXT") {
    if (mode === "AUDIO" && !canCreateAudio) {
      Alert.alert("Gravação indisponível", "A gravação depende da autorização e dos recursos do seu acompanhamento.");
      return;
    }
    setComposerMode(mode);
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
    setContent("");
    textCreateRef.current = null;
    await load();
    hapticSuccess();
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

  async function setDiscussionStatus(item: SessionItem, discussed: boolean) {
    if (!canManageDiscussion || busyId) return;
    setBusyId(item.id);
    setError("");
    setSuccess("");
    try {
      await api(`/session-items/${item.id}/discussion-status`, {
        method: "PATCH",
        body: JSON.stringify({ discussed, expectedVersion: item.version, operationId: uuidV7() }),
      });
      // Não atualizar o status apenas localmente: recarregar o registro confirmado pela API.
      await load();
      hapticSuccess();
      if (discussed) setConversationTab("done");
      else setConversationTab("pending");
      setSuccess(discussed ? "Assunto marcado como conversado." : "Assunto voltou para a próxima sessão.");
    } catch {
      setError("Não foi possível atualizar o assunto. Atualize a lista e tente novamente.");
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
      ...(canManageDiscussion ? [{
        text: item.discussedAt ? "Voltar para conversar" : "Marcar como conversado",
        onPress: () => void setDiscussionStatus(item, !item.discussedAt),
      }] : []),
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
          <Ionicons name="shield-checkmark-outline" size={21} color={palette.strong} />
        </View>
        <View style={styles.shareCopy}>
          <Text style={styles.shareHeading}>Compartilhamento dos registros</Text>
          <Text style={styles.shareText}>{sharingDescription}</Text>
        </View>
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

      <View style={styles.createRow}>
        <Pressable accessibilityRole="button" accessibilityLabel="Escrever assunto para a sessão"
          onPress={() => openComposer("TEXT")}
          style={({ pressed }) => [styles.createCard, { backgroundColor: palette.faint, borderColor: palette.border }, pressed && styles.pressed]}>
          <Ionicons name="create-outline" size={22} color={palette.strong} />
          <Text style={[styles.createLabel, { color: palette.strong }]}>Escrever assunto</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Gravar áudio para a sessão"
          accessibilityState={{ disabled: !canCreateAudio }}
          onPress={() => openComposer("AUDIO")}
          style={({ pressed }) => [styles.createCard, { backgroundColor: palette.faint, borderColor: palette.border }, pressed && styles.pressed, !canCreateAudio && styles.createDisabled]}>
          <Ionicons name="mic-outline" size={22} color={palette.strong} />
          <Text style={[styles.createLabel, { color: palette.strong }]}>Gravar áudio</Text>
        </Pressable>
      </View>

      <View style={[styles.conversationTabs, { borderColor: palette.border, backgroundColor: palette.faint }]} accessibilityRole="tablist">
        {([
          ["pending", `Para conversar (${pendingCount}${countSuffix})`],
          ["done", `Já conversados (${doneCount}${countSuffix})`],
        ] as const).map(([key, label]) => (
          <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected: conversationTab === key }}
            onPress={() => { hapticSelection(); setConversationTab(key); setDetailId(null); }}
            style={[styles.conversationTab, conversationTab === key && { backgroundColor: palette.strong }]}>
            <Text numberOfLines={1} style={[styles.conversationTabText, { color: conversationTab === key ? colors.textOnAction : palette.strong }]}>{label}</Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.listToolbar}>
        <Text style={styles.listHeading}>{conversationTab === "pending" ? "Assuntos para a próxima sessão" : "Assuntos já conversados"}</Text>
        <Pressable accessibilityRole="button" onPress={() => setSortDirection((v) => v === "newest" ? "oldest" : "newest")}
          style={styles.sortAction} accessibilityLabel="Alternar ordenação por data">
          <Text style={[styles.sortText, { color: palette.strong }]}>{sortDirection === "newest" ? "Mais recentes" : "Mais antigos"}</Text>
          <Ionicons name="swap-vertical" size={17} color={palette.strong} />
        </Pressable>
      </View>
      <Text style={styles.listExplanation}>{conversationTab === "pending"
        ? "Registros que você deseja levar para conversar na terapia."
        : "Registros preservados no histórico, que podem voltar para pendentes."}</Text>

      <Pressable accessibilityRole="button" accessibilityLabel={searchOpen ? "Fechar busca" : "Buscar assuntos"}
        onPress={() => { setSearchOpen((v) => !v); setQuery(""); }} style={styles.searchToggle}>
        <Ionicons name={searchOpen ? "close-outline" : "search-outline"} size={17} color={palette.strong} />
        <Text style={[styles.searchToggleText, { color: palette.strong }]}>{searchOpen ? "Fechar busca" : "Buscar nos assuntos"}</Text>
      </Pressable>
      {searchOpen ? (
        <View style={[styles.searchBox, { borderColor: palette.border }]}>
          <Ionicons name="search-outline" size={19} color={colors.textMuted} />
          <TextInput accessibilityLabel="Buscar assuntos" placeholder="Buscar por palavra…"
            placeholderTextColor={colors.textMuted} value={query} onChangeText={setQuery}
            autoCorrect={false} autoCapitalize="none" autoComplete="off"
            importantForAutofill="no" style={styles.searchInput} />
        </View>
      ) : null}

      {loading ? (
        <SessionSkeleton />
      ) : error && items.length === 0 ? null : visibleItems.length === 0 ? (
        <View style={styles.empty}>
          <View style={[styles.emptyIcon, { backgroundColor: palette.soft }]}>
            <Ionicons name={conversationTab === "done" ? "checkmark-done-outline" : "document-text-outline"} size={25} color={palette.strong} />
          </View>
          <Text style={styles.emptyTitle}>{conversationTab === "done" ? "Nenhum assunto conversado" : items.length === 0 ? "Nenhum assunto registrado" : "Nenhum assunto encontrado"}</Text>
          <Text style={styles.emptyText}>{conversationTab === "done"
            ? "Quando marcar um assunto como conversado, ele ficará disponível aqui."
            : "Quando quiser levar algo para a terapia, escreva uma anotação ou grave um áudio."}</Text>
          {query ? <TextButton accentColor={palette.strong} onPress={() => setQuery("")}>Limpar busca</TextButton> : null}
          {!canManageDiscussion && items.length > 0 ? <Text style={styles.statusUnavailable}>A marcação de assuntos ficará disponível após a atualização do servidor.</Text> : null}
        </View>
      ) : (
        <View style={styles.sessionEntries}>
          {visibleItems.map((item) => {
            const isEditing = editingId === item.id;
            const isBusy = busyId === item.id;
            const body = item.content?.trim() ?? "";
            return (
              <View key={item.id} style={[styles.entryCard, { borderColor: palette.border }]}>
                <View style={styles.itemTop}>
                  <Pressable accessibilityRole="button" accessibilityLabel={item.type === "AUDIO" ? "Abrir registro de áudio" : "Abrir assunto da sessão"}
                    onPress={() => { hapticSelection(); setDetailId(item.id); }}
                    style={({ pressed }) => [styles.itemMain, pressed && styles.itemPressed]}>
                    <View style={[styles.itemIcon, { backgroundColor: palette.soft }]}>
                      <Ionicons name={item.type === "AUDIO" ? "mic-outline" : "document-text-outline"} size={22} color={palette.strong} />
                    </View>
                    <View style={styles.itemCopy}>
                      <Text numberOfLines={2} style={styles.itemContent}>
                        {item.type === "AUDIO" ? "Áudio para a sessão" : snippet(body, 72) || "Assunto sem texto"}
                      </Text>
                      <Text style={styles.itemMeta}>{formatFullDate(item.authoredAt)}</Text>
                      {item.type === "AUDIO" ? (
                        <Text style={[styles.audioDuration, { color: palette.strong }]}>Gravação · {formatDuration(item.durationSeconds)}</Text>
                      ) : <Text numberOfLines={2} style={styles.previewText}>{snippet(body, 150)}</Text>}
                      {item.discussedAt ? <Text style={styles.discussedDate}>Conversado · {formatFullDate(item.discussedAt)}</Text> : null}
                    </View>
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel="Mais opções para o assunto"
                    hitSlop={8} disabled={isBusy} onPress={() => showItemActions(item)}
                    style={({ pressed }) => [styles.moreButton, pressed && styles.pressed, isBusy && styles.disabled]}>
                    <Ionicons name="ellipsis-horizontal" size={22} color={palette.strong} />
                  </Pressable>
                </View>
                {isEditing ? (
                  <View style={styles.editWrap}>
                    <Field label="Editar assunto compartilhado" value={editingText} onChangeText={setEditingText}
                      multiline maxLength={10000} autoComplete="off" autoCorrect={false}
                      importantForAutofill="no" style={styles.editArea} />
                    <View style={styles.editActions}>
                      <Button compact accentColor={palette.strong} disabled={isBusy || !editingText.trim()}
                        onPress={() => void update(item)}>{isBusy ? "Salvando…" : "Salvar alterações"}</Button>
                      <TextButton accentColor={palette.strong} onPress={cancelEdit}>Cancelar</TextButton>
                    </View>
                  </View>
                ) : null}
                {canManageDiscussion ? (
                  <Pressable accessibilityRole="button" accessibilityState={{ disabled: isBusy }} disabled={isBusy}
                    accessibilityLabel={item.discussedAt ? "Voltar assunto para conversar" : "Marcar assunto como conversado"}
                    onPress={() => void setDiscussionStatus(item, !item.discussedAt)}
                    style={[styles.discussionAction, { backgroundColor: palette.faint }]}>
                    <Ionicons name={item.discussedAt ? "arrow-undo-outline" : "checkmark-circle-outline"} size={17} color={palette.strong} />
                    <Text style={[styles.discussionActionText, { color: palette.strong }]}>{item.discussedAt ? "Voltar para conversar" : "Marcar como conversado"}</Text>
                  </Pressable>
                ) : null}
              </View>
            );
          })}
          {items.length === 100 ? <Text style={styles.limitNote}>Exibindo os 100 registros mais recentes. Para acessar o histórico completo, será necessária paginação.</Text> : null}
        </View>
      )}

        </ScrollView>
      </KeyboardAvoidingView>

      {composerOpen ? (
        <SessionComposer
          key={composerMode}
          initialMode={composerMode}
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
              <View style={[styles.detailShared, { backgroundColor: palette.faint }]}><Ionicons name="people-outline" size={18} color={palette.strong} /><Text style={styles.detailSharedText}>{sharingDescription}</Text></View>
              {selectedItem.type === "TEXT" && editingId !== selectedItem.id ? (
                <Pressable accessibilityRole="button" onPress={() => { if (selectedItem) startEdit(selectedItem); }} style={styles.modalAction}>
                  <Ionicons name="create-outline" size={20} color={palette.strong} /><Text style={[styles.modalActionText, { color: palette.strong }]}>Editar assunto</Text>
                </Pressable>
              ) : null}
              {canManageDiscussion ? (
                <Pressable accessibilityRole="button" disabled={busyId === selectedItem.id}
                  onPress={() => { void setDiscussionStatus(selectedItem, !selectedItem.discussedAt); setDetailId(null); }} style={styles.modalAction}>
                  <Ionicons name={selectedItem.discussedAt ? "arrow-undo-outline" : "checkmark-circle-outline"} size={20} color={palette.strong} />
                  <Text style={[styles.modalActionText, { color: palette.strong }]}>{selectedItem.discussedAt ? "Voltar para conversar" : "Marcar como conversado"}</Text>
                </Pressable>
              ) : null}
              <Pressable accessibilityRole="button" onPress={() => { if (selectedItem) confirmRemove(selectedItem); }} style={styles.modalAction}>
                <Ionicons name="trash-outline" size={20} color={colors.danger ?? "#A83C42"} /><Text style={[styles.modalActionText, { color: colors.danger ?? "#A83C42" }]}>Excluir assunto</Text>
              </Pressable>
            </ScrollView>
          ) : null}
        </SafeAreaView>
      </Modal>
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
  shareCopy: { flex: 1, minWidth: 0, gap: 4 },
  shareHeading: { color: colors.text, fontSize: 13, fontWeight: "800", lineHeight: 18 },
  shareText: { color: colors.textMuted, fontSize: 12, lineHeight: 18 },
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
  createRow: { flexDirection: "row", alignItems: "stretch", gap: 9 },
  createCard: { flex: 1, minHeight: 70, borderRadius: 17, borderWidth: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 9 },
  createLabel: { fontSize: 13, fontWeight: "800", flexShrink: 1 },
  createDisabled: { opacity: 0.55 },
  conversationTabs: { flexDirection: "row", padding: 4, borderWidth: 1, borderRadius: 999, gap: 4 },
  conversationTab: { flex: 1, minWidth: 0, minHeight: 46, justifyContent: "center", alignItems: "center", borderRadius: 999, paddingHorizontal: 8 },
  conversationTabText: { fontSize: 12.5, fontWeight: "800" },
  listToolbar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  listHeading: { flex: 1, minWidth: 0, color: colors.text, fontSize: 16, fontWeight: "800" },
  listExplanation: { color: colors.textMuted, fontSize: 12, lineHeight: 18, marginTop: -10 },
  sortAction: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 38 },
  sortText: { fontSize: 11.5, fontWeight: "700" },
  searchToggle: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 2 },
  searchToggleText: { fontSize: 12, fontWeight: "700" },
  sessionEntries: { gap: 10, paddingBottom: 12 },
  entryCard: { borderWidth: 1, backgroundColor: colors.surface, borderRadius: 21, paddingHorizontal: 14, paddingVertical: 16, gap: 9 },
  previewText: { fontSize: 12.5, lineHeight: 18, color: colors.textMuted },
  discussedDate: { fontSize: 11, lineHeight: 16, color: colors.positive },
  discussionAction: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 38, paddingHorizontal: 13, borderRadius: 999, alignSelf: "flex-start", marginLeft: 56 },
  discussionActionText: { fontSize: 12, fontWeight: "700" },
  limitNote: { color: colors.textMuted, fontSize: 11, lineHeight: 17, textAlign: "center" },
  statusUnavailable: { color: colors.textMuted, fontSize: 11, lineHeight: 17, textAlign: "center" },
  detailSharedText: { flex: 1, color: colors.textMuted, fontSize: 12, lineHeight: 18 },
  modalAction: { minHeight: 42, flexDirection: "row", alignItems: "center", gap: 11 },
  modalActionText: { fontSize: 14, fontWeight: "700" },
});
