import { Button, ErrorText, Screen, Title } from "@/shared/ui";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type PropsWithChildren } from "react";
import { AppState } from "react-native";
import { api, clearSession, publicApi, restoreSession, saveLoginTokens, setAccessToken } from "@/lib/api";
import { biometricCanEnable, biometricDisable, biometricEnable, biometricIsEnabled, biometricUnlock } from "@/lib/biometric-gate";
import { BiometricLockScreen } from "@/features/security/components/BiometricLockScreen";
import type { AuthTokens, User } from "@/lib/types";
import { syncPushRegistrationIfGranted, unregisterCurrentPushDevice } from "@/lib/notifications";
import { syncEmotionReminderForAccount } from "@/lib/emotion-reminder";
import { deviceTimeZoneSync } from "@/lib/device-time-zone";
import { clearPatientPhotoCache } from "@/features/patient/profile/components/PatientPhotoAvatar";

type AuthContextValue = {
  user: User | null;
  loading: boolean;
  login(email: string, password: string): Promise<void>;
  logout(): Promise<void>;
  logoutAll(): Promise<void>;
  reloadUser(): Promise<void>;
  biometricEnabled: boolean;
  enableBiometric(): Promise<void>;
  disableBiometric(): Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function supportsMobile(user: User) {
  return user.role === "PATIENT" || user.role === "PSYCHOLOGIST";
}

async function rejectUnsupportedMobileAccount() {
  await clearSession();
  throw new Error("Esta conta não pode ser usada neste aplicativo.");
}

export function AuthProvider({ children }: PropsWithChildren) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [retry, setRetry] = useState(0);
  const [biometricEnabled, setBiometricEnabled] = useState(false);
  const [locked, setLocked] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState("");
  const unlockingRef = useRef(false);
  const enabledRef = useRef(false);
  const userRef = useRef<User | null>(null);
  const lockedRef = useRef(false);

  useEffect(() => { enabledRef.current = biometricEnabled; userRef.current = user; lockedRef.current = locked; }, [biometricEnabled, user, locked]);

  // Fuso do aparelho: ao autenticar e ao voltar ao primeiro plano; nunca sobrepõe ajuste manual. Falhas são silenciosas.
  useEffect(() => {
    const accountId = user?.id;
    if (!accountId) { deviceTimeZoneSync.reset(); return; }
    const sync = () => {
      if (lockedRef.current) return;
      void deviceTimeZoneSync.run(accountId, userRef.current).then(view => {
        if (view) setUser(current => current && current.id === accountId ? { ...current, timeZone: view.timeZone, timeZoneSource: view.source } : current);
      });
    };
    sync();
    const listener = AppState.addEventListener("change", status => { if (status === "active") sync(); });
    return () => listener.remove();
  }, [user?.id, locked]);
  useEffect(() => {
    // Ao sair do aplicativo, ocultar imediatamente qualquer conteúdo sensível.
    const sub = AppState.addEventListener("change", (status) => {
      if (status === "background" && enabledRef.current && userRef.current) {
        setAccessToken(null);
        setLocked(true);
        setUnlockError("");
      }
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    const accountId = user?.role === "PATIENT" ? user.id : null;
    void syncEmotionReminderForAccount(accountId).catch(() => undefined);
    const listener = AppState.addEventListener("change", (status) => {
      if (status === "active" && accountId) {
        void syncEmotionReminderForAccount(accountId).catch(() => undefined);
      }
    });
    return () => listener.remove();
  }, [user?.id, user?.role]);
  const reloadUser = useCallback(async () => {
    const me = await api<User>("/me");
    if (!supportsMobile(me)) {
      setUser(null);
      await rejectUnsupportedMobileAccount();
    }
    setUser(me);
    void syncPushRegistrationIfGranted().catch(() => undefined);
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void (async () => {
      try {
        if (await biometricIsEnabled()) {
          if (active) { setBiometricEnabled(true); setLocked(true); }
          return;
        }
        if (await restoreSession()) {
          const me = await api<User>("/me");
          if (!supportsMobile(me)) {
            await clearSession();
            if (active) setUser(null);
            return;
          }
          if (active) setUser(me);
          void syncPushRegistrationIfGranted().catch(() => undefined);
        }
      } catch {
        if (active) { setUser(null); setUnavailable(true); }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [retry]);

  const login = useCallback(async (email: string, password: string) => {
    const tokens = await publicApi<AuthTokens>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
    });
    await saveLoginTokens(tokens);
    const me = await api<User>("/me");
    if (!supportsMobile(me)) {
      setUser(null);
      await rejectUnsupportedMobileAccount();
    }
    setUser(me);
    void syncPushRegistrationIfGranted().catch(() => undefined);
  }, []);

  const enableBiometric = useCallback(async () => {
    if (!user) throw new Error("Entre na sua conta antes de ativar a biometria.");
    if (!await biometricCanEnable()) throw new Error("Não há biometria forte cadastrada neste aparelho.");
    await biometricEnable(user.id);
    enabledRef.current = true;
    setBiometricEnabled(true);
  }, [user]);

  const disableBiometric = useCallback(async () => {
    await biometricDisable();
    enabledRef.current = false;
    setBiometricEnabled(false);
  }, []);

  const unlock = useCallback(async () => {
    if (unlockingRef.current) return;
    unlockingRef.current = true;
    setUnlocking(true);
    setUnlockError("");
    try {
      const expectedUser = await biometricUnlock();
      if (!await restoreSession()) throw new Error("Sua sessão expirou. Entre com e-mail e senha.");
      const me = await api<User>("/me");
      if (!supportsMobile(me) || me.id !== expectedUser) {
        await clearSession();
        await biometricDisable();
        enabledRef.current = false;
        setBiometricEnabled(false);
        setUser(null);
        throw new Error("A conta salva não corresponde à biometria. Entre com sua senha.");
      }
      setUser(me);
      setLocked(false);
      void syncPushRegistrationIfGranted().catch(() => undefined);
    } catch (cause) {
      setUnlockError(cause instanceof Error ? cause.message : "Não foi possível desbloquear. Tente novamente.");
    } finally {
      unlockingRef.current = false;
      setUnlocking(false);
    }
  }, []);

  const usePassword = useCallback(async () => {
    try { await biometricDisable(); } finally {
      await clearSession();
      enabledRef.current = false;
      setBiometricEnabled(false);
      setUser(null);
      setLocked(false);
      setUnlockError("");
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      try { await unregisterCurrentPushDevice(); } catch {}
      try { await api<void>("/auth/logout", { method: "POST" }); } catch {}
    } finally {
      await clearSession();
      clearPatientPhotoCache();
      await biometricDisable();
      enabledRef.current = false;
      setBiometricEnabled(false);
      setLocked(false);
      setUser(null);
    }
  }, []);

  const logoutAll = useCallback(async () => {
    await api<void>("/auth/logout-all", { method: "POST" });
    await clearSession();
    clearPatientPhotoCache();
    await biometricDisable();
    enabledRef.current = false;
    setBiometricEnabled(false);
    setLocked(false);
    setUser(null);
  }, []);

  const value = useMemo(() => ({ user, loading, login, logout, logoutAll, reloadUser, biometricEnabled, enableBiometric, disableBiometric }), [user, loading, login, logout, logoutAll, reloadUser, biometricEnabled, enableBiometric, disableBiometric]);
  if (locked) return <BiometricLockScreen busy={unlocking} error={unlockError} onUnlock={() => void unlock()} onPassword={() => void usePassword()} />;
  if (unavailable) return <Screen><Title>Acesso temporariamente indisponível</Title><ErrorText message="Não foi possível validar sua sessão. Sua credencial foi preservada com segurança." /><Button disabled={loading} onPress={() => { setUnavailable(false); setRetry(x => x + 1); }}>Tentar novamente</Button><Button variant="secondary" onPress={() => void logout().then(() => setUnavailable(false))}>Sair apenas deste dispositivo</Button></Screen>;
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth deve ser usado dentro de AuthProvider");
  return value;
}
