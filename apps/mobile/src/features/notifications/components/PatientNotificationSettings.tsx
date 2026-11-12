import { useCallback, useEffect, useState } from "react";
import {
  AppState,
  Linking,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { api } from "@/lib/api";
import {
  emotionReminderPermissionGranted,
  readEmotionReminderSettings,
  setEmotionReminderSettings,
  syncEmotionReminderForAccount,
  type EmotionReminderSettings,
} from "@/lib/emotion-reminder";
import { notificationPermissionStatus } from "@/lib/notifications";
import { useAuth } from "@/providers/auth-provider";
import { colors, spacing } from "@/theme/tokens";

type Kind = "GOAL" | "ACTIVITY" | "INVITATION";
type Preference = { kind: Kind; enabled: boolean };
type Response = { available: boolean; preferences: Preference[] };

const CATEGORY: ReadonlyArray<{
  kind: Kind;
  label: string;
  description: string;
}> = [
  {
    kind: "GOAL",
    label: "Novas metas",
    description: "Quando uma meta de acompanhamento for definida para você.",
  },
  {
    kind: "ACTIVITY",
    label: "Novas atividades",
    description: "Quando uma atividade terapêutica for indicada.",
  },
  {
    kind: "INVITATION",
    label: "Convites",
    description: "Quando receber um convite para acompanhamento.",
  },
];

const HOURS = [8, 12, 18, 20, 21] as const;
const DEFAULT: EmotionReminderSettings = { enabled: false, hour: 20, minute: 0 };

function EmotionReminderSetting({ accentColor = colors.primary }: { accentColor?: string }) {
  const { user } = useAuth();
  const [settings, setSettings] = useState<EmotionReminderSettings>(DEFAULT);
  const [permission, setPermission] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    if (user?.role !== "PATIENT") return;
    const [saved, granted] = await Promise.all([
      readEmotionReminderSettings(user.id),
      emotionReminderPermissionGranted(),
    ]);
    setSettings(saved);
    setPermission(granted);
  }, [user?.id, user?.role]);

  useEffect(() => {
    if (user?.role !== "PATIENT") return;
    let mounted = true;
    setLoading(true);
    void Promise.all([
      readEmotionReminderSettings(user.id),
      emotionReminderPermissionGranted(),
    ]).then(([saved, granted]) => {
      if (mounted) { setSettings(saved); setPermission(granted); }
    }).catch(() => { if (mounted) setError("Não foi possível consultar o lembrete."); })
      .finally(() => { if (mounted) setLoading(false); });
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void refresh().catch(() => undefined);
        void syncEmotionReminderForAccount(user.id).catch(() => undefined);
      }
    });
    return () => { mounted = false; sub.remove(); };
  }, [user?.id, user?.role, refresh]);

  async function save(next: EmotionReminderSettings) {
    if (user?.role !== "PATIENT" || busy) return;
    setBusy(true);
    setError("");
    try {
      await setEmotionReminderSettings(user.id, next);
      setSettings(next);
      setPermission(await emotionReminderPermissionGranted());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível programar o lembrete.");
      void refresh().catch(() => undefined);
    } finally {
      setBusy(false);
    }
  }

  if (user?.role !== "PATIENT") return null;
  const disabled = loading || busy;
  return (
    <View style={reminderStyles.container}>
      <View style={reminderStyles.line}>
        <View style={reminderStyles.copy}>
          <Text style={reminderStyles.title}>Lembrete para registrar emoção</Text>
          <Text style={reminderStyles.description}>
            Um convite discreto para perceber como você se sente, sem obrigação.
          </Text>
        </View>
        <Switch
          accessibilityLabel="Ativar lembrete de registro emocional"
          value={settings.enabled}
          disabled={disabled}
          onValueChange={(enabled) => void save({ ...settings, enabled })}
          trackColor={{ false: colors.border, true: colors.primarySoft }}
          thumbColor={settings.enabled ? accentColor : colors.surface}
        />
      </View>
      <Text style={reminderStyles.label}>Horário do lembrete</Text>
      <View style={reminderStyles.times} accessibilityRole="radiogroup">
        {HOURS.map((hour) => {
          const selected = settings.hour === hour && settings.minute === 0;
          return (
            <Pressable
              key={hour}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected, disabled }}
              disabled={disabled}
              onPress={() => void save({ ...settings, hour, minute: 0 })}
              style={[reminderStyles.time, { borderColor: selected ? accentColor : colors.border },
                selected && { backgroundColor: colors.primaryFaint }]}
            >
              <Text style={[reminderStyles.timeText, selected && { color: accentColor, fontWeight: "700" }]}>
                {`${String(hour).padStart(2, "0")}:00`}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={reminderStyles.note}>
        Desativado por padrão. O horário segue o relógio deste dispositivo.
        Lembretes locais funcionam independentemente dos avisos push do Acolira.
      </Text>
      {settings.enabled && !permission ? (
        <Pressable style={reminderStyles.openSettings} accessibilityRole="button"
          onPress={() => void Linking.openSettings()}>
          <Text style={{ color: accentColor, fontWeight: "700" }}>
            Permitir notificações nas configurações do aparelho
          </Text>
        </Pressable>
      ) : null}
      {error ? <Text accessibilityRole="alert" style={reminderStyles.error}>{error}</Text> : null}
    </View>
  );
}

const reminderStyles = StyleSheet.create({
  container: { paddingVertical: 14, gap: spacing.sm, borderTopWidth: 1, borderColor: colors.border },
  line: { flexDirection: "row", gap: spacing.md, alignItems: "center" },
  copy: { flex: 1, gap: 5 },
  title: { color: colors.text, fontSize: 15, fontWeight: "700" },
  description: { color: colors.textMuted, fontSize: 12.5, lineHeight: 19 },
  label: { color: colors.text, fontSize: 13, fontWeight: "600", marginTop: 3 },
  times: { flexDirection: "row", gap: 7, flexWrap: "wrap" },
  time: { paddingHorizontal: 13, paddingVertical: 9, minHeight: 40, borderRadius: 18,
    borderWidth: 1, justifyContent: "center", alignItems: "center" },
  timeText: { color: colors.text, fontSize: 12.5 },
  note: { color: colors.textMuted, fontSize: 11.5, lineHeight: 17 },
  openSettings: { alignSelf: "flex-start", paddingVertical: 9 },
  error: { color: colors.danger, fontSize: 12, lineHeight: 18 },
});


export function PatientNotificationSettings({
  accentColor = colors.primary,
}: {
  accentColor?: string;
}) {
  const { user } = useAuth();
  const [preferences, setPreferences] = useState<Preference[]>([]);
  const [available, setAvailable] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyKind, setBusyKind] = useState<Kind | null>(null);
  const [permission, setPermission] = useState("undetermined");
  const [error, setError] = useState("");

  const refreshPermission = useCallback(async () => {
    try {
      setPermission(await notificationPermissionStatus());
    } catch {
      setPermission("unsupported");
    }
  }, []);

  useEffect(() => {
    if (user?.role !== "PATIENT") return;
    let mounted = true;
    setLoading(true);
    setAvailable(false);
    setPreferences([]);
    setError("");

    void api<Response>("/me/patient-push-preferences")
      .then((response) => {
        if (!mounted) return;
        setAvailable(response.available);
        setPreferences(response.preferences);
      })
      .catch(() => {
        if (mounted) setAvailable(false);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    void refreshPermission();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void refreshPermission();
    });
    return () => {
      mounted = false;
      sub.remove();
    };
  }, [user?.id, user?.role, refreshPermission]);

  async function change(kind: Kind, enabled: boolean) {
    if (!available || busyKind) return;
    setBusyKind(kind);
    setError("");
    try {
      await api<void>("/me/patient-push-preferences", {
        method: "PUT",
        body: JSON.stringify({ kind, enabled }),
      });
      setPreferences((items) => items.map((item) =>
        item.kind === kind ? { ...item, enabled } : item,
      ));
    } catch {
      setError("Não foi possível salvar esta preferência. Tente novamente.");
    } finally {
      setBusyKind(null);
    }
  }

  if (user?.role !== "PATIENT") return null;

  return (
    <View style={styles.section}>
      <Text style={styles.title}>Quais avisos deseja receber?</Text>
      <Text style={styles.description}>
        Escolha os assuntos que deseja receber. Nenhum aviso mostra informações clínicas.
      </Text>

      {CATEGORY.map(({ kind, label, description }) => {
        const enabled = preferences.some((p) => p.kind === kind && p.enabled);
        const disabled = !available || loading || busyKind !== null;
        return (
          <View key={kind} style={styles.item}>
            <View style={styles.copy}>
              <Text style={styles.label}>{label}</Text>
              <Text style={styles.description}>{description}</Text>
            </View>
            <Switch
              accessibilityLabel={label}
              accessibilityRole="switch"
              accessibilityState={{ checked: enabled, disabled }}
              value={enabled}
              disabled={disabled}
              onValueChange={(value) => void change(kind, value)}
              trackColor={{ false: colors.border, true: colors.primarySoft }}
              thumbColor={enabled ? accentColor : colors.surface}
            />
          </View>
        );
      })}

      {!loading && !available ? (
        <Text accessibilityRole="alert" style={styles.note}>
          As preferências por categoria ainda não estão disponíveis no servidor. Nenhuma opção foi ativada.
        </Text>
      ) : (
        <Text style={styles.note}>
          As escolhas ficam salvas na sua conta. Para receber avisos neste aparelho, ative também o controle geral acima.
        </Text>
      )}

      {permission === "denied" ? (
        <Pressable
          accessibilityRole="button"
          style={styles.openSettings}
          onPress={() => void Linking.openSettings().catch(() =>
            setError("Não foi possível abrir as configurações do aparelho."),
          )}
        >
          <Text style={[styles.openSettingsText, { color: accentColor }]}>
            Abrir configurações do aparelho
          </Text>
        </Pressable>
      ) : null}
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}

      <View style={styles.reminderArea}>
        <Text style={styles.title}>Lembrete pessoal</Text>
        <EmotionReminderSetting accentColor={accentColor} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { backgroundColor: colors.surface, padding: spacing.md, gap: spacing.sm, borderRadius: 18, borderWidth: 1, borderColor: colors.border },
  title: { fontSize: 15, fontWeight: "700", color: colors.text },
  description: { fontSize: 12.5, lineHeight: 18, color: colors.textMuted },
  item: { flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: 64, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, paddingTop: spacing.sm },
  copy: { flex: 1, gap: 3 },
  label: { color: colors.text, fontSize: 14, fontWeight: "600" },
  note: { color: colors.textMuted, fontSize: 12, lineHeight: 18 },
  error: { color: colors.danger, fontSize: 12, lineHeight: 18 },
  openSettings: { minHeight: 44, alignSelf: "flex-start", justifyContent: "center" },
  openSettingsText: { fontSize: 13.5, fontWeight: "700" },
  reminderArea: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, marginTop: spacing.sm, paddingTop: spacing.md },
});
