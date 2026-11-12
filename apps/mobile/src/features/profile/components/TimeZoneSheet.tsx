import { useEffect, useMemo, useState } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { putTimeZone, resetToAutomaticTimeZone } from "@/lib/device-time-zone";
import {
  TIME_ZONE_EXPLANATION, buildTimeZoneOptions, describeTimeZone, filterTimeZones, getDeviceTimeZone, timeZoneErrorMessage, timeZoneLabel,
} from "@/lib/time-zone";
import { useAuth } from "@/providers/auth-provider";
import { colors } from "@/theme/tokens";

const VISIBLE_RESULTS = 40;

/** Texto curto para a linha de configurações: origem e fuso em uso. */
export function useTimeZoneSummary(): string {
  const { user } = useAuth();
  const info = describeTimeZone(user, getDeviceTimeZone());
  return info.zone ? `${info.origin} · ${info.zone}` : info.origin;
}

/** Fuso horário da conta: mostra o fuso em uso e permite voltar ao automático ou escolher manualmente. */
export function TimeZoneSheet({ visible, onClose, accentColor = colors.primary }: { visible: boolean; onClose: () => void; accentColor?: string }) {
  const { user, reloadUser } = useAuth();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [picking, setPicking] = useState(false);
  const [query, setQuery] = useState("");
  const options = useMemo(() => (picking ? buildTimeZoneOptions() : []), [picking]);
  const found = useMemo(() => filterTimeZones(options, query), [options, query]);
  const device = getDeviceTimeZone();
  const info = describeTimeZone(user, device);

  useEffect(() => {
    if (!visible) { setPicking(false); setQuery(""); setError(""); setSuccess(""); return; }
    let active = true;
    setLoading(true);
    void reloadUser().catch(() => { if (active) setError("Não foi possível atualizar as informações agora."); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [visible, reloadUser]);

  const save = async (action: () => Promise<{ timeZone: string | null }>) => {
    if (saving) return;
    setSaving(true); setError(""); setSuccess("");
    try {
      const result = await action();
      await reloadUser().catch(() => undefined);
      setPicking(false); setQuery("");
      setSuccess(result.timeZone ? `Fuso atualizado: ${timeZoneLabel(result.timeZone)}.` : "Fuso automático ativado.");
    } catch (cause) {
      setError(timeZoneErrorMessage((cause as { status?: number } | null)?.status));
    } finally {
      setSaving(false);
    }
  };

  const close = () => { if (!saving) onClose(); };

  return (
    <Modal visible={visible} transparent animationType="slide" statusBarTranslucent onRequestClose={close}>
      <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <Pressable accessibilityRole="button" accessibilityLabel="Fechar fuso horário" onPress={close} style={styles.scrim} />
        <SafeAreaView edges={["bottom"]} style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <Text accessibilityRole="header" style={styles.title}>Fuso horário</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Fechar" disabled={saving} onPress={close} style={styles.close}>
              <Ionicons name="close" size={22} color={colors.text} />
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
            <View style={styles.current} accessible accessibilityLabel={`Fuso em uso: ${info.zone ?? "não definido"}. ${info.origin}.`}>
              {loading ? <ActivityIndicator color={accentColor} accessibilityLabel="Carregando" /> : null}
              <Text style={styles.currentZone}>{info.zone ?? "Ainda não definido"}</Text>
              <Text style={styles.currentOrigin}>{info.origin}</Text>
            </View>
            <Text style={styles.help}>{TIME_ZONE_EXPLANATION}</Text>

            <Pressable
              accessibilityRole="button" accessibilityState={{ disabled: saving }} disabled={saving}
              onPress={() => void save(resetToAutomaticTimeZone)}
              style={[styles.action, { borderColor: accentColor }, saving && styles.disabled]}>
              <Text style={[styles.actionText, { color: accentColor }]}>{saving ? "Salvando..." : "Usar o fuso do aparelho"}</Text>
              {device ? <Text style={styles.actionHint}>{timeZoneLabel(device)}</Text> : null}
            </Pressable>
            <Pressable
              accessibilityRole="button" accessibilityState={{ expanded: picking, disabled: saving }} disabled={saving}
              onPress={() => setPicking(value => !value)}
              style={[styles.action, { borderColor: accentColor }, saving && styles.disabled]}>
              <Text style={[styles.actionText, { color: accentColor }]}>Escolher manualmente</Text>
            </Pressable>

            {picking ? (
              <View style={styles.picker}>
                <TextInput
                  value={query} onChangeText={setQuery} editable={!saving}
                  autoCapitalize="none" autoCorrect={false} returnKeyType="search" maxLength={64}
                  placeholder="Buscar cidade ou fuso (ex.: Manaus)" placeholderTextColor={colors.textSubtle}
                  accessibilityLabel="Buscar fuso horário" style={styles.input}
                />
                {found.length === 0 ? <Text style={styles.help}>Nenhum fuso encontrado. Tente outro termo.</Text> : null}
                {found.slice(0, VISIBLE_RESULTS).map(option => {
                  const selected = user?.timeZone === option.id && user.timeZoneSource === "MANUAL";
                  return (
                    <Pressable
                      key={option.id} accessibilityRole="button" accessibilityLabel={option.label}
                      accessibilityState={{ selected, disabled: saving }} disabled={saving}
                      onPress={() => void save(() => putTimeZone(option.id, "MANUAL"))}
                      style={({ pressed }) => [styles.option, pressed && styles.pressed]}>
                      <Text style={styles.optionText}>{option.label}</Text>
                      {selected ? <Ionicons name="checkmark" size={20} color={accentColor} /> : null}
                    </Pressable>
                  );
                })}
                {found.length > VISIBLE_RESULTS ? <Text style={styles.help}>Mostrando {VISIBLE_RESULTS} de {found.length}. Refine a busca para ver outros.</Text> : null}
              </View>
            ) : null}

            {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
            {success ? <Text accessibilityLiveRegion="polite" style={[styles.success, { color: accentColor }]}>{success}</Text> : null}
          </ScrollView>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: "flex-end" },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(0,0,0,0.5)" },
  sheet: { maxHeight: "90%", borderTopLeftRadius: 27, borderTopRightRadius: 27, backgroundColor: colors.surface },
  handle: { width: 40, height: 5, borderRadius: 5, backgroundColor: colors.border, alignSelf: "center", marginTop: 11 },
  header: { paddingHorizontal: 22, paddingVertical: 13, flexDirection: "row", alignItems: "center" },
  title: { flex: 1, color: colors.text, fontSize: 21, fontWeight: "800" },
  close: { borderRadius: 22, width: 44, height: 44, backgroundColor: colors.surfaceMuted, alignItems: "center", justifyContent: "center" },
  content: { paddingHorizontal: 22, paddingBottom: 28, gap: 11 },
  current: { gap: 3, padding: 14, borderRadius: 12, backgroundColor: colors.surfaceMuted },
  currentZone: { color: colors.text, fontSize: 16, fontWeight: "700" },
  currentOrigin: { color: colors.textMuted, fontSize: 13 },
  help: { color: colors.textMuted, fontSize: 13, lineHeight: 20 },
  action: { minHeight: 52, borderWidth: 1, borderRadius: 13, alignItems: "center", justifyContent: "center", paddingHorizontal: 14, paddingVertical: 8 },
  actionText: { fontSize: 14, fontWeight: "700" },
  actionHint: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  picker: { gap: 4 },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: 12, minHeight: 52, paddingHorizontal: 14, color: colors.text, fontSize: 15 },
  option: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  optionText: { flex: 1, color: colors.text, fontSize: 14, lineHeight: 19 },
  pressed: { backgroundColor: colors.primaryFaint },
  error: { color: colors.danger, fontSize: 13, lineHeight: 19 },
  success: { fontSize: 13, lineHeight: 19, fontWeight: "600" },
  disabled: { opacity: 0.5 },
});
