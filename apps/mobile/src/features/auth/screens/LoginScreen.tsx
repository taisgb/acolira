import { useRef, useState } from "react";
import { Link, router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/providers/auth-provider";
import { readPendingInvitation } from "@/lib/pending-actions";
import { colors } from "@/theme/tokens";
import { mobileEnvironment } from "@/lib/environment";
import { ACCOUNT_RECOVERY_LINK_LABEL, accountRecoveryUrl } from "@/features/auth/model/account-recovery-link";

// Arquivos de imagem reais e independentes, sem ilustrações montadas na interface.
const logo = require("../../../../assets/login/acolira-logo.png");
const botanicalBranch = require("../../../../assets/login/botanical-branch.png");
const softWaves = require("../../../../assets/login/soft-waves.png");
const branchAspectRatio = 450 / 909;
const wavesAspectRatio = 1430 / 528;

export default function LoginScreen() {
  const { login } = useAuth();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const passwordRef = useRef<TextInput>(null);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [focusedField, setFocusedField] = useState<"email" | "password" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const canSubmit = email.trim().length > 0 && password.length > 0 && !busy;
  const compact = height < 740;

  async function submit() {
    if (!canSubmit) return;
    setBusy(true);
    setError("");
    try {
      await login(email, password);
      const pendingInvite = await readPendingInvitation();
      router.replace(pendingInvite ? "/invite" : "/");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível entrar.");
    } finally {
      setBusy(false);
    }
  }

  async function openAccountRecovery() {
    try {
      await Linking.openURL(accountRecoveryUrl(mobileEnvironment.linkHost));
    } catch {
      Alert.alert("Não foi possível abrir a página", "Confira sua conexão e tente novamente.");
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.fill}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          style={styles.fill}
          contentContainerStyle={[
            styles.scrollContent,
            { minHeight: Math.max(0, height - insets.top - insets.bottom) },
          ]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
          showsVerticalScrollIndicator={false}
          removeClippedSubviews={false}
        >
          <View style={[styles.canvas, compact && styles.scrollCompact]} collapsable={false}>
          {/* Keep the decorative native layer mounted on Android: its children are
              absolutely positioned and must not be flattened or scroll-clipped. */}
          <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" collapsable={false} style={styles.artLayer}>
            <View style={[styles.branchFrame, { width: Math.min(width * 0.32, 150) }]}>
              <Image
                source={botanicalBranch}
                resizeMode="contain"
                style={[styles.branch, {
                  width: Math.min(width * 0.48, 215),
                  right: -Math.min(width * 0.16, 70),
                }]}
              />
            </View>
            <Image
              source={softWaves}
              resizeMode="contain"
              style={[styles.waves, { width: width + 48 }]}
            />
          </View>
          <View style={styles.content}>
            <Image source={logo} resizeMode="contain" accessible accessibilityLabel="Acolira" style={styles.logo} />

            <View style={[styles.intro, compact && styles.introCompact]}>
              <View style={styles.eyebrowPill}>
                <Text style={styles.eyebrow}>ACOMPANHAMENTO EMOCIONAL</Text>
              </View>
              <Text style={[styles.heading, width < 375 && styles.headingNarrow]}>Seu espaço{"\n"}no Acolira</Text>
              <Text style={styles.description}>
                Entre para registrar, acompanhar ou cuidar do seu espaço profissional.
              </Text>
            </View>

            <View style={[styles.formCard, compact && styles.formCardCompact]}>
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>E-mail</Text>
                <View style={[styles.inputShell, focusedField === "email" && styles.inputShellFocused]}>
                  <Ionicons name="mail-outline" size={21} color={colors.textMuted} accessible={false} />
                  <TextInput
                    style={styles.textInput}
                    accessibilityLabel="E-mail"
                    value={email}
                    onChangeText={(value) => { setEmail(value); if (error) setError(""); }}
                    placeholder="seu@email.com"
                    placeholderTextColor={colors.textSubtle}
                    selectionColor={colors.primary}
                    keyboardType="email-address"
                    textContentType="username"
                    autoComplete="email"
                    autoCapitalize="none"
                    autoCorrect={false}
                    enterKeyHint="next"
                    returnKeyType="next"
                    onSubmitEditing={() => passwordRef.current?.focus()}
                    onFocus={() => setFocusedField("email")}
                    onBlur={() => setFocusedField(null)}
                  />
                </View>
              </View>

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Senha</Text>
                <View style={[styles.inputShell, focusedField === "password" && styles.inputShellFocused]}>
                  <Ionicons name="lock-closed-outline" size={21} color={colors.textMuted} accessible={false} />
                  <TextInput
                    ref={passwordRef}
                    style={styles.textInput}
                    accessibilityLabel="Senha"
                    value={password}
                    onChangeText={(value) => { setPassword(value); if (error) setError(""); }}
                    placeholder="Sua senha"
                    placeholderTextColor={colors.textSubtle}
                    selectionColor={colors.primary}
                    secureTextEntry={!showPassword}
                    textContentType="password"
                    autoComplete="current-password"
                    autoCapitalize="none"
                    autoCorrect={false}
                    enterKeyHint="go"
                    returnKeyType="go"
                    onSubmitEditing={() => { void submit(); }}
                    onFocus={() => setFocusedField("password")}
                    onBlur={() => setFocusedField(null)}
                  />
                  <Pressable
                    onPress={() => setShowPassword((value) => !value)}
                    accessibilityRole="button"
                    accessibilityLabel={showPassword ? "Ocultar senha" : "Mostrar senha"}
                    hitSlop={6}
                    style={styles.visibilityButton}
                  >
                    <Ionicons
                      name={showPassword ? "eye-outline" : "eye-off-outline"}
                      size={23}
                      color={colors.textMuted}
                      accessible={false}
                    />
                  </Pressable>
                </View>
              </View>

              {error ? (
                <Text accessibilityRole="alert" style={styles.errorMessage}>{error}</Text>
              ) : null}

              <Pressable
                accessibilityRole="button"
                accessibilityLabel={busy ? "Entrando" : "Entrar"}
                accessibilityState={{ disabled: !canSubmit, busy }}
                disabled={!canSubmit}
                onPress={() => { void submit(); }}
                style={({ pressed }) => [
                  styles.submitButton,
                  !canSubmit && styles.submitButtonDisabled,
                  pressed && canSubmit && styles.submitButtonPressed,
                ]}
              >
                {busy ? (
                  <ActivityIndicator color={colors.textOnAction} />
                ) : (
                  <>
                    <Text style={styles.submitText}>Entrar</Text>
                    <Ionicons name="arrow-forward-outline" size={24} color={colors.textOnAction} style={styles.submitArrow} accessible={false} />
                  </>
                )}
              </Pressable>

              <Link href="/(auth)/recover" style={styles.recoverLink}>
                Esqueci minha senha
              </Link>
              <Pressable
                accessibilityRole="link"
                accessibilityLabel={ACCOUNT_RECOVERY_LINK_LABEL}
                accessibilityHint="Abre a página de recuperação no navegador. Vale para contas encerradas há 30 dias ou menos."
                onPress={() => { void openAccountRecovery(); }}
                hitSlop={6}
              >
                <Text style={styles.recoverLink}>{ACCOUNT_RECOVERY_LINK_LABEL}</Text>
              </Pressable>
            </View>

            <View style={styles.bottomArea}>
              <View style={styles.divider} accessible={false}>
                <View style={styles.dividerRule} />
                <View style={styles.dividerDot} />
                <View style={styles.dividerRule} />
              </View>
              <View style={styles.registerRow}>
                <Text style={styles.registerPrompt}>Ainda não tem uma conta?</Text>
                <Link href="/(auth)/register" style={styles.registerLink}>Criar conta</Link>
              </View>
            </View>
          </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#F8FAF7" },
  fill: { flex: 1 },
  canvas: { flexGrow: 1, position: "relative", overflow: "hidden", paddingHorizontal: 24, paddingTop: 12, paddingBottom: 30 },
  artLayer: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, zIndex: 0 },
  // Frame confines the existing branch to the heading's right margin.
  branchFrame: { position: "absolute", top: 96, right: 0, height: 155, overflow: "hidden" },
  branch: {
    position: "absolute",
    top: -12,
    aspectRatio: branchAspectRatio,
    opacity: 0.6,
  },
  waves: {
    position: "absolute",
    bottom: 0,
    left: -24,
    aspectRatio: wavesAspectRatio,
    opacity: 0.65,
  },
  scrollContent: { flexGrow: 1 },
  scrollCompact: { paddingTop: 4, paddingBottom: 22 },
  content: { width: "100%", maxWidth: 460, alignSelf: "center", flex: 1, zIndex: 1 },
  logo: { width: 238, height: 78, alignSelf: "flex-start", marginLeft: -3 },
  intro: { marginTop: 15, gap: 0 },
  introCompact: { marginTop: 6 },
  eyebrowPill: {
    alignSelf: "flex-start",
    backgroundColor: "#E9F1EC",
    paddingHorizontal: 17,
    paddingVertical: 9,
    borderRadius: 999,
    marginBottom: 17,
  },
  eyebrow: { fontSize: 10, fontWeight: "700", color: "#365D4C", letterSpacing: 1.35 },
  heading: { fontSize: 37, lineHeight: 40, letterSpacing: -1.1, fontWeight: "800", color: colors.text },
  headingNarrow: { fontSize: 34, lineHeight: 38 },
  description: { maxWidth: 410, marginTop: 13, fontSize: 15, lineHeight: 23, color: colors.textMuted },
  formCard: {
    marginTop: 27,
    backgroundColor: colors.surface,
    padding: 21,
    borderRadius: 23,
    borderWidth: 1,
    borderColor: "#E2E9E4",
    gap: 17,
    shadowColor: "#315649",
    shadowOffset: { width: 0, height: 8 },
    shadowRadius: 16,
    shadowOpacity: 0.045,
    elevation: 1,
  },
  formCardCompact: { marginTop: 21 },
  fieldGroup: { gap: 9 },
  fieldLabel: { fontSize: 14, fontWeight: "700", color: colors.text },
  inputShell: {
    minHeight: 54,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingLeft: 14,
    paddingRight: 6,
    borderWidth: 1,
    borderColor: "#CBD7D0",
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  inputShellFocused: { borderColor: colors.primary, borderWidth: 1.5 },
  textInput: { color: colors.text, fontSize: 15, flex: 1, minWidth: 0, paddingVertical: 13 },
  visibilityButton: { width: 44, height: 48, alignItems: "center", justifyContent: "center" },
  errorMessage: { fontSize: 13, lineHeight: 19, color: colors.danger },
  submitButton: {
    minHeight: 54,
    marginTop: 5,
    paddingHorizontal: 22,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    backgroundColor: colors.primary,
  },
  submitButtonDisabled: { backgroundColor: "#A8BFB5" },
  submitButtonPressed: { backgroundColor: colors.primaryPressed, transform: [{ scale: 0.992 }] },
  submitText: { color: colors.textOnAction, fontSize: 17, fontWeight: "700" },
  submitArrow: { position: "absolute", right: 19 },
  recoverLink: {
    color: colors.primary,
    alignSelf: "center",
    fontSize: 14,
    fontWeight: "700",
    textDecorationLine: "underline",
    textDecorationColor: "#91B3A4",
    paddingVertical: 9,
  },
  bottomArea: { marginTop: 34, paddingTop: 0, paddingBottom: 25, gap: 18 },
  divider: { flexDirection: "row", alignItems: "center", gap: 13, paddingHorizontal: 36 },
  dividerRule: { height: 1, flex: 1, backgroundColor: "#D4DDD7" },
  dividerDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "#D7A16C" },
  registerRow: { flexDirection: "row", justifyContent: "center", flexWrap: "wrap", alignItems: "center", gap: 6 },
  registerPrompt: { color: colors.textMuted, fontSize: 14 },
  registerLink: { color: colors.primary, fontSize: 14, fontWeight: "800", textDecorationLine: "underline", textDecorationColor: "#91B3A4" },
});
