import * as SecureStore from "expo-secure-store";

// Dois itens distintos: flag sem autenticação para saber se devemos bloquear a UI;
// confirmação criptograficamente protegida pelo sistema operacional, invalidada
// quando a biometria cadastrada muda. Nunca armazenamos a senha nem dados clínicos.
const ENABLED = "acolira.biometric.enabled.v1";
const GRANT = "acolira.biometric.grant.v1";
const LOCAL = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY } as const;
const PROTECTED = {
  ...LOCAL,
  requireAuthentication: true,
  authenticationPrompt: "Desbloqueie seu Acolira com biometria",
} as const;

export async function biometricIsEnabled(): Promise<boolean> {
  return (await SecureStore.getItemAsync(ENABLED, LOCAL)) === "yes";
}

export async function biometricCanEnable(): Promise<boolean> {
  return SecureStore.canUseBiometricAuthentication();
}

export async function biometricEnable(userId: string): Promise<void> {
  if (!await biometricCanEnable()) throw new Error("Cadastre uma digital ou reconhecimento facial seguro nas configurações do dispositivo.");
  try {
    // No Android, a criação da chave também requer confirmação biométrica.
    await SecureStore.setItemAsync(GRANT, userId, PROTECTED);
    // No iOS a leitura é que exige a biometria.
    if ((await SecureStore.getItemAsync(GRANT, PROTECTED)) !== userId) {
      throw new Error("Não foi possível confirmar a biometria.");
    }
    await SecureStore.setItemAsync(ENABLED, "yes", LOCAL);
  } catch (error) {
    await SecureStore.deleteItemAsync(GRANT, LOCAL).catch(() => undefined);
    await SecureStore.deleteItemAsync(ENABLED, LOCAL).catch(() => undefined);
    throw error;
  }
}

export async function biometricUnlock(): Promise<string> {
  if (!await biometricIsEnabled()) throw new Error("Entrada biométrica não ativada.");
  const granted = await SecureStore.getItemAsync(GRANT, PROTECTED);
  if (!granted) throw new Error("Biometria alterada ou indisponível. Entre com sua senha novamente.");
  return granted;
}

export async function biometricDisable(): Promise<void> {
  // A limpeza também ocorre em logout local e revogação de sessões.
  await SecureStore.deleteItemAsync(ENABLED, LOCAL);
  await SecureStore.deleteItemAsync(GRANT, LOCAL).catch(() => undefined);
}
