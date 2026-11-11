import { useEffect, useState } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import {
  Alert, KeyboardAvoidingView, Modal, Platform, Pressable,
  ScrollView, StyleSheet, Text, TextInput, View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { colors } from "@/theme/tokens";

/** Componente compartilhado entre paciente e psicóloga, sem persistência das senhas. */
export function ChangePasswordSheet({
  visible,
  onClose,
  accentColor = colors.primary,
}: {
  visible: boolean;
  onClose: () => void;
  accentColor?: string;
}) {
  const { logout } = useAuth();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    if (visible) return;
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setError("");
    setShowPassword(false);
  }, [visible]);

  const close = () => { if (!busy) onClose(); };

  const submit = async () => {
    if (busy) return;
    setError("");
    if (!currentPassword) {
      setError("Informe sua senha atual.");
      return;
    }
    if (newPassword.length < 12 || newPassword.length > 128) {
      setError("A nova senha deve ter de 12 a 128 caracteres.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("A confirmação não corresponde à nova senha.");
      return;
    }
    if (currentPassword === newPassword) {
      setError("Escolha uma senha diferente da atual.");
      return;
    }

    setBusy(true);
    try {
      await api<void>("/auth/password", {
        method: "POST",
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      // A API revoga todas as sessões. Apagar também os tokens e biometria locais.
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      onClose();
      try {
        await logout();
        Alert.alert(
          "Senha alterada",
          "Todas as sessões foram encerradas. Entre novamente com a nova senha.",
        );
      } catch {
        Alert.alert(
          "Senha alterada",
          "A nova senha já está ativa, mas não foi possível limpar totalmente a sessão local. Reinicie o aplicativo antes de entrar novamente.",
        );
      }
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === "INVALID_CREDENTIALS") {
        setError("A senha atual não confere. Tente novamente.");
      } else if (cause instanceof ApiError && cause.code === "RATE_LIMITED") {
        setError("Muitas tentativas. Aguarde antes de tentar novamente.");
      } else {
        setError("Não foi possível alterar a senha. Verifique a conexão e tente novamente.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" statusBarTranslucent onRequestClose={close}>
      <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <Pressable accessibilityRole="button" accessibilityLabel="Fechar alteração de senha"
          onPress={close} style={styles.scrim} />
        <SafeAreaView edges={["bottom"]} style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <Text accessibilityRole="header" style={styles.title}>Alterar senha</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Fechar" disabled={busy}
              onPress={close} style={styles.close}>
              <Ionicons name="close" size={22} color={colors.text} />
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
            <Text style={styles.help}>Sua nova senha protege o acesso à sua conta. Ao salvar, todas as sessões serão encerradas.</Text>
            <Text style={styles.label}>Senha atual</Text>
            <TextInput
              testID="change-password-current"
              value={currentPassword} onChangeText={setCurrentPassword}
              secureTextEntry={!showPassword} textContentType="password" autoComplete="current-password"
              autoCapitalize="none" autoCorrect={false} maxLength={128}
              editable={!busy} placeholder="Digite sua senha atual" placeholderTextColor={colors.textSubtle}
              style={styles.input} accessibilityLabel="Senha atual"
            />
            <Text style={styles.label}>Nova senha</Text>
            <TextInput
              testID="change-password-new"
              value={newPassword} onChangeText={setNewPassword}
              secureTextEntry={!showPassword} textContentType="newPassword" autoComplete="new-password"
              autoCapitalize="none" autoCorrect={false} maxLength={128}
              editable={!busy} placeholder="Mínimo de 12 caracteres" placeholderTextColor={colors.textSubtle}
              style={styles.input} accessibilityLabel="Nova senha"
            />
            <Text style={styles.label}>Confirmar nova senha</Text>
            <TextInput
              testID="change-password-confirm"
              value={confirmPassword} onChangeText={setConfirmPassword}
              secureTextEntry={!showPassword} textContentType="newPassword" autoComplete="new-password"
              autoCapitalize="none" autoCorrect={false} maxLength={128}
              editable={!busy} placeholder="Repita a nova senha" placeholderTextColor={colors.textSubtle}
              style={styles.input} accessibilityLabel="Confirmar nova senha"
            />
            <Pressable onPress={() => setShowPassword((value) => !value)}
              disabled={busy} style={styles.visibility} accessibilityRole="button"
              accessibilityLabel={showPassword ? "Ocultar senhas" : "Mostrar senhas"}>
              <Ionicons name={showPassword ? "eye-off-outline" : "eye-outline"} size={19} color={accentColor} />
              <Text style={[styles.visibilityText, { color: accentColor }]}>
                {showPassword ? "Ocultar senhas" : "Mostrar senhas"}
              </Text>
            </Pressable>
            {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
            <Pressable
              testID="change-password-submit" accessibilityRole="button"
              accessibilityState={{ disabled: busy }} disabled={busy}
              style={[styles.submit, { backgroundColor: accentColor }, busy && styles.disabled]}
              onPress={() => void submit()}>
              <Text style={styles.submitText}>{busy ? "Alterando senha..." : "Salvar nova senha"}</Text>
            </Pressable>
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
  close: { borderRadius: 18, width: 36, height: 36, backgroundColor: colors.surfaceMuted, alignItems: "center", justifyContent: "center" },
  content: { paddingHorizontal: 22, paddingBottom: 28, gap: 11 },
  help: { color: colors.textMuted, fontSize: 13, lineHeight: 20, marginBottom: 6 },
  label: { color: colors.text, fontSize: 13, fontWeight: "700", marginTop: 4 },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: 12, minHeight: 52, paddingHorizontal: 14, color: colors.text, fontSize: 15 },
  visibility: { flexDirection: "row", alignItems: "center", gap: 8, alignSelf: "flex-start", paddingVertical: 8 },
  visibilityText: { fontSize: 13, fontWeight: "600" },
  error: { color: colors.danger, fontSize: 13, lineHeight: 19 },
  submit: { marginTop: 8, minHeight: 52, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  submitText: { color: colors.textOnAction, fontSize: 14, fontWeight: "700" },
  disabled: { opacity: 0.5 },
});
