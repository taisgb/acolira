// Biometria de dispositivo é exclusiva dos aplicativos nativos. Nunca simular
// confirmação biométrica nem persistir credenciais no navegador.
export async function biometricIsEnabled(): Promise<boolean> { return false; }
export async function biometricCanEnable(): Promise<boolean> { return false; }
export async function biometricEnable(_userId: string): Promise<void> {
  throw new Error("A biometria está disponível apenas no aplicativo para Android e iOS.");
}
export async function biometricUnlock(): Promise<string> {
  throw new Error("A biometria não está disponível no navegador.");
}
export async function biometricDisable(): Promise<void> {}
