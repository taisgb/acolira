import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect } from "expo-router";
import { api, apiBinary } from "@/lib/api";
import type { SessionItem } from "@/lib/types";
import { VoiceNoteRecorder } from "@/components/voice-note-recorder";
import { PatientSpaceBar } from "@/components/professional-space-brand";
import { RemoteAudio } from "@/components/remote-audio";
import { Button, ErrorText, Field, Screen, Skeleton, Subtitle, TextButton, Title } from "@/components/ui";
import { colors, radius, spacing } from "@/theme/tokens";
import { uuidV7 } from "@/lib/id";
import { hapticSelection, hapticSuccess } from "@/lib/haptics";
import { useProfessionalSpace } from "@/providers/professional-space-provider";

type SessionGroup = {
  label: "Hoje" | "Ontem" | "Mais antigos";
  items: SessionItem[];
};

function startOfDay(value: Date) {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
}

function sessionGroupLabel(dateValue: string): SessionGroup["label"] {
  const date = new Date(dateValue);
  const today = startOfDay(new Date());
  const target = startOfDay(date);
  const diffDays = Math.round((today - target) / 86_400_000);

  if (diffDays === 0) return "Hoje";
  if (diffDays === 1) return "Ontem";
  return "Mais antigos";
}

function formatSessionDate(dateValue: string) {
  const date = new Date(dateValue);

  if (Number.isNaN(date.getTime())) return "";

  const time = date.toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });

  const group = sessionGroupLabel(dateValue);

  if (group === "Hoje") return `Hoje · ${time}`;
  if (group === "Ontem") return `Ontem · ${time}`;

  const dayMonth = date
    .toLocaleDateString("pt-BR", {
      day: "numeric",
      month: "short",
    })
    .replace(".", "");

  return `${dayMonth} · ${time}`;
}

function formatDuration(seconds: number | null) {
  const total = Math.max(0, Math.round(seconds ?? 0));
  const minutes = Math.floor(total / 60);
  const remaining = total % 60;
  return `${minutes}:${String(remaining).padStart(2, "0")}`;
}

function groupSessionItems(items: SessionItem[]): SessionGroup[] {
  const ordered = [...items].sort(
    (a, b) => new Date(b.authoredAt).getTime() - new Date(a.authoredAt).getTime(),
  );

  const map = new Map<SessionGroup["label"], SessionItem[]>();

  for (const item of ordered) {
    const label = sessionGroupLabel(item.authoredAt);
    const current = map.get(label) ?? [];
    current.push(item);
    map.set(label, current);
  }

  const order: SessionGroup["label"][] = ["Hoje", "Ontem", "Mais antigos"];

  return order
    .filter((label) => map.has(label))
    .map((label) => ({ label, items: map.get(label) ?? [] }));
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

  const groups = useMemo(() => groupSessionItems(items), [items]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    // Deny-by-default enquanto a capability ainda não foi resolvida ou se a consulta falhar.
    setCanCreateAudio(false);

    try {
      const [rows, capabilities] = await Promise.all([
        api<SessionItem[]>("/session-items?limit=100"),
        api<{ canCreateAudio: boolean }>("/session-items/capabilities").catch(() => ({
          canCreateAudio: false,
        })),
      ]);

      setItems(rows);
      setCanCreateAudio(capabilities.canCreateAudio === true);
    } catch {
      setError("Não foi possível carregar seus assuntos.");
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  useEffect(() => {
    if (!success) return;

    const timer = setTimeout(() => setSuccess(""), 2800);
    return () => clearTimeout(timer);
  }, [success]);

  function openComposer() {
    hapticSelection();
    setSuccess("");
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
      hapticSuccess();
      setSuccess("O assunto foi excluído.");
    } catch {
      setError("Não foi possível excluir agora. Tente novamente.");
    } finally {
      setBusyId("");
    }
  }

  return (
    <Screen>
      <PatientSpaceBar />
      <View style={styles.header}>
        <Title>Sessão</Title>
        <Subtitle>Guarde aqui o que você quer lembrar de conversar.</Subtitle>
      </View>

      <View style={[styles.shareNotice, { backgroundColor: palette.faint, borderColor: palette.border }]}>
        <Ionicons
          name="information-circle-outline"
          size={19}
          color={palette.strong}
        />
        <Text style={styles.shareText}>
          Este espaço é privado. Só você pode visualizar, editar ou excluir estes assuntos.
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
          {items.length === 0 ? (
            <TextButton accentColor={palette.strong} onPress={() => void load()}>Tentar novamente</TextButton>
          ) : null}
        </View>
      ) : null}

      {!composerOpen ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Adicionar assunto para a próxima sessão"
          onPress={openComposer}
          style={({ pressed }) => [
            styles.addButton,
            { backgroundColor: palette.strong },
            pressed && styles.pressed,
          ]}
        >
          <Ionicons name="add" size={20} color="#FFFFFF" />
          <Text style={styles.addButtonText}>Adicionar assunto</Text>
        </Pressable>
      ) : (
        <View style={styles.composer}>
          <View style={styles.composerHeader}>
            <View style={styles.composerTitleWrap}>
              <Text style={styles.composerTitle}>Adicionar para a próxima sessão</Text>
              <Text style={styles.composerHint}>
                Registre um pensamento, situação ou assunto que você quer retomar.
              </Text>
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Fechar formulário"
              hitSlop={8}
              onPress={closeComposer}
              style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
            >
              <Ionicons name="close" size={20} color={colors.textMuted} />
            </Pressable>
          </View>

          <Field
            label="O que você quer lembrar de conversar?"
            value={content}
            onChangeText={(value) => {
              setContent(value);
              if (textCreateRef.current?.content !== value.trim()) {
                textCreateRef.current = null;
              }
            }}
            multiline
            maxLength={10000}
            placeholder="Escreva um pensamento, situação ou assunto…"
            style={styles.textArea}
          />

          <Button accentColor={palette.strong} onPress={() => void add()} disabled={saving || !content.trim()}>
            {saving ? "Salvando…" : "Salvar assunto"}
          </Button>

          {canCreateAudio ? (
            <>
              <View style={styles.composerDivider} />

              <VoiceNoteRecorder
                disabled={saving}
                onReady={async (wav) => uploadAudio(wav)}
              />
            </>
          ) : null}
        </View>
      )}

      {loading ? (
        <SessionSkeleton />
      ) : items.length === 0 ? (
        <View style={styles.empty}>
          <View style={[styles.emptyIcon, { backgroundColor: palette.soft }]}>
            <Ionicons name="bookmark-outline" size={24} color={palette.strong} />
          </View>

          <Text style={styles.emptyTitle}>Nada anotado para a próxima sessão</Text>
          <Text style={styles.emptyText}>
            Quando surgir algo que você queira lembrar de conversar, pode guardar aqui.
          </Text>

          {!composerOpen ? (
            <Button compact accentColor={palette.strong} onPress={openComposer}>Adicionar assunto</Button>
          ) : null}
        </View>
      ) : (
        <View style={styles.groups}>
          {groups.map((group) => (
            <View key={group.label} style={styles.group}>
              <Text style={styles.groupTitle}>{group.label}</Text>

              <View style={styles.list}>
                {group.items.map((item, index) => {
                  const isEditing = editingId === item.id;
                  const isBusy = busyId === item.id;

                  return (
                    <View
                      key={item.id}
                      style={[
                        styles.item,
                        index !== group.items.length - 1 && styles.itemDivider,
                      ]}
                    >
                      <View style={styles.itemTop}>
                        <Pressable
                          disabled={item.type !== "TEXT" || isEditing}
                          onPress={() => startEdit(item)}
                          style={({ pressed }) => [
                            styles.itemMain,
                            pressed && item.type === "TEXT" && styles.itemPressed,
                          ]}
                        >
                          {item.type === "TEXT" ? (
                            <Text numberOfLines={3} style={styles.itemContent}>
                              {item.content || "Assunto sem texto"}
                            </Text>
                          ) : (
                            <View style={styles.audioTitleRow}>
                              <View style={styles.audioIcon}>
                                <Ionicons name="mic-outline" size={17} color={palette.strong} />
                              </View>
                              <View style={styles.audioTitleCopy}>
                                <Text style={styles.itemContent}>Áudio gravado</Text>
                                <Text style={styles.audioDuration}>
                                  {formatDuration(item.durationSeconds)}
                                </Text>
                              </View>
                            </View>
                          )}

                          <Text style={styles.itemMeta}>{formatSessionDate(item.authoredAt)}</Text>
                        </Pressable>

                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Mais opções"
                          disabled={isBusy}
                          hitSlop={8}
                          onPress={() => showItemActions(item)}
                          style={({ pressed }) => [
                            styles.moreButton,
                            pressed && styles.pressed,
                            isBusy && styles.disabled,
                          ]}
                        >
                          <Ionicons
                            name="ellipsis-horizontal"
                            size={20}
                            color={colors.textMuted}
                          />
                        </Pressable>
                      </View>

                      {isEditing ? (
                        <View style={styles.editWrap}>
                          <Field
                            label="Editar assunto"
                            value={editingText}
                            onChangeText={setEditingText}
                            multiline
                            maxLength={10000}
                            style={styles.editArea}
                          />

                          <View style={styles.editActions}>
                            <Button
                              compact
                              accentColor={palette.strong}
                              disabled={isBusy || !editingText.trim()}
                              onPress={() => void update(item)}
                            >
                              {isBusy ? "Salvando…" : "Salvar"}
                            </Button>
                            <TextButton accentColor={palette.strong} onPress={cancelEdit}>Cancelar</TextButton>
                          </View>
                        </View>
                      ) : null}

                      {item.type === "AUDIO" ? (
                        <View style={styles.audioPlayer}>
                          <RemoteAudio
                            getUrl={async () =>
                              (
                                await api<{ url: string }>(
                                  `/session-items/${item.id}/audio-url`,
                                  { method: "POST" },
                                )
                              ).url
                            }
                          />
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
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    gap: 4,
  },

  shareNotice: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    borderRadius: radius.md,
    backgroundColor: colors.primaryFaint,
    borderWidth: 1,
    borderColor: colors.primarySoft,
  },

  shareText: {
    flex: 1,
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 18,
  },

  successNotice: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderRadius: radius.sm,
    backgroundColor: colors.primaryFaint,
  },

  successText: {
    flex: 1,
    color: colors.positive,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "600",
  },

  errorWrap: {
    gap: spacing.xs,
  },

  addButton: {
    minHeight: 48,
    borderRadius: radius.sm,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.primary,
  },

  addButtonText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "700",
  },

  composer: {
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },

  composerHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
  },

  composerTitleWrap: {
    flex: 1,
    gap: 3,
  },

  composerTitle: {
    color: colors.text,
    fontSize: 16,
    lineHeight: 21,
    fontWeight: "700",
  },

  composerHint: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 18,
  },

  iconButton: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceMuted,
  },

  textArea: {
    minHeight: 112,
    textAlignVertical: "top",
  },

  composerDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
  },

  skeletonWrap: {
    gap: spacing.md,
  },

  skeletonList: {
    gap: spacing.sm,
  },

  empty: {
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xl,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
  },

  emptyIcon: {
    width: 48,
    height: 48,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.primarySoft,
  },

  emptyTitle: {
    color: colors.text,
    fontSize: 17,
    lineHeight: 22,
    fontWeight: "700",
    textAlign: "center",
  },

  emptyText: {
    maxWidth: 310,
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 19,
    textAlign: "center",
  },

  groups: {
    gap: spacing.lg,
  },

  group: {
    gap: spacing.sm,
  },

  groupTitle: {
    color: colors.text,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: "800",
  },

  list: {
    borderRadius: radius.md,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },

  item: {
    paddingHorizontal: spacing.md,
    paddingVertical: 14,
    gap: spacing.sm,
  },

  itemDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },

  itemTop: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
  },

  itemMain: {
    flex: 1,
    minWidth: 0,
    gap: spacing.xs,
    borderRadius: radius.sm,
  },

  itemPressed: {
    opacity: 0.7,
  },

  itemContent: {
    color: colors.text,
    fontSize: 15,
    lineHeight: 21,
    fontWeight: "600",
  },

  itemMeta: {
    color: colors.textSubtle,
    fontSize: 11,
    lineHeight: 16,
  },

  moreButton: {
    width: 40,
    height: 40,
    marginTop: -7,
    marginRight: -8,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },

  audioTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },

  audioIcon: {
    width: 34,
    height: 34,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.primaryFaint,
  },

  audioTitleCopy: {
    flex: 1,
    minWidth: 0,
  },

  audioDuration: {
    color: colors.textMuted,
    fontSize: 11,
    lineHeight: 16,
  },

  audioPlayer: {
    paddingTop: 2,
  },

  editWrap: {
    gap: spacing.sm,
    paddingTop: spacing.xs,
  },

  editArea: {
    minHeight: 100,
    textAlignVertical: "top",
  },

  editActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    flexWrap: "wrap",
  },

  pressed: {
    opacity: 0.82,
  },

  disabled: {
    opacity: 0.42,
  },
});
