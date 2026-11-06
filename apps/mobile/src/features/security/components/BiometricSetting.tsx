import { useState } from "react";
import { Alert, Switch } from "react-native";
import { useAuth } from "@/providers/auth-provider";
import { SettingsRow } from "@/features/profile/components/ProfileSettings";
import { colors } from "@/theme/tokens";

export function BiometricSetting({ last = false, accentColor = colors.primary }: { last?: boolean; accentColor?: string }) {
  const { biometricEnabled, enableBiometric, disableBiometric } = useAuth();
  const [busy, setBusy] = useState(false);

  async function change(next: boolean) {
    if (busy) return;
    setBusy(true);
    try {
      if (next) await enableBiometric();
      else await disableBiometric();
    } catch (e) {
      Alert.alert("Biometria", e instanceof Error ? e.message : "Não foi possível atualizar a opção.");
    } finally { setBusy(false); }
  }

  return <SettingsRow
    icon="finger-print-outline"
    title="Entrar com biometria"
    description="Protege a abertura do aplicativo. Use e-mail e senha caso a biometria esteja indisponível."
    accentColor={accentColor}
    last={last}
    trailing={<Switch value={biometricEnabled} disabled={busy} onValueChange={(value) => void change(value)} trackColor={{ true: accentColor, false: colors.border }} accessibilityLabel="Exigir biometria ao abrir o Acolira" accessibilityRole="switch" />}
  />;
}
