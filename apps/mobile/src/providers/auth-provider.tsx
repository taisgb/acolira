import { Button, ErrorText, Screen, Title } from "@/components/ui";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type PropsWithChildren } from "react";
import { api, clearSession, publicApi, restoreSession, saveLoginTokens } from "@/lib/api";
import type { AuthTokens, User } from "@/lib/types";
import { syncPushRegistrationIfGranted, unregisterCurrentPushDevice } from "@/lib/notifications";

type AuthContextValue = {
  user: User | null;
  loading: boolean;
  login(email: string, password: string): Promise<void>;
  logout(): Promise<void>;
  logoutAll(): Promise<void>;
  reloadUser(): Promise<void>;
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

  const logout = useCallback(async () => {
    try {
      try { await unregisterCurrentPushDevice(); } catch {}
      try { await api<void>("/auth/logout", { method: "POST" }); } catch {}
    } finally {
      await clearSession();
      setUser(null);
    }
  }, []);

  const logoutAll = useCallback(async () => {
    await api<void>("/auth/logout-all", { method: "POST" });
    await clearSession();
    setUser(null);
  }, []);

  const value = useMemo(() => ({ user, loading, login, logout, logoutAll, reloadUser }), [user, loading, login, logout, logoutAll, reloadUser]);
  if (unavailable) return <Screen><Title>Acesso temporariamente indisponível</Title><ErrorText message="Não foi possível validar sua sessão. Sua credencial foi preservada com segurança." /><Button disabled={loading} onPress={() => { setUnavailable(false); setRetry(x => x + 1); }}>Tentar novamente</Button><Button variant="secondary" onPress={() => void logout().then(() => setUnavailable(false))}>Sair apenas deste dispositivo</Button></Screen>;
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth deve ser usado dentro de AuthProvider");
  return value;
}
