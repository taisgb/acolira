import { useEffect, useRef, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { Text } from "react-native";
import { api, ApiError, publicApi, saveLoginTokens } from "@/lib/api";
import type { AuthTokens } from "@/lib/types";
import { invitationEntry, invitationMatches, invitationMessages, type Invitation } from "@/features/invitations/model/invitation";
import { clearPendingInvitation, readPendingInvitation, savePendingInvitation } from "@/lib/pending-actions";
import { Brand, Button, Card, ErrorText, Field, Loading, Screen, Subtitle, Title } from "@/shared/ui";
import { useAuth } from "@/providers/auth-provider";

export default function InviteScreen() {
  const params = useLocalSearchParams<{ token?: string }>();
  const { user, loading, login, logout, reloadUser } = useAuth();
  const [token, setToken] = useState("");
  const [invite, setInvite] = useState<Invitation | null>(null);
  const [mode, setMode] = useState<"intro" | "register" | "login">("intro");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [error, setError] = useState("");
  async function resolve(value: string) {
    const next = await publicApi<Invitation>("/invitations/resolve", { method: "POST", body: JSON.stringify({ token: value }) });
    setInvite(next); return next;
  }
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const incoming = typeof params.token === "string" ? params.token : await readPendingInvitation();
        if (!incoming || !/^[A-Za-z0-9_-]{43}$/.test(incoming)) { if (active) setInvite({state:"INVALID"}); return; }
        await savePendingInvitation(incoming);
        if (active) { setToken(incoming); await resolve(incoming); }
      } catch { if (active) setInvite({state:"TEMPORARY"}); }
    })();
    return () => { active = false; };
  }, [params.token]);
  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError("");
    try { await action(); }
    catch (cause) {
      const code = cause instanceof ApiError ? cause.code.replace(/^INVITATION_/, "") : "TEMPORARY";
      setError(invitationMessages[code] ?? (cause instanceof Error ? cause.message : invitationMessages.TEMPORARY ?? "Tente novamente em instantes."));
    } finally { lock.current = false; setBusy(false); setPassword(""); }
  }
  async function finish() { await clearPendingInvitation(); await reloadUser(); router.replace("/"); }
  async function submit() {
    await run(async () => {
      if (!invite) return;
      if (mode === "register" && !user) {
        const tokens = await publicApi<AuthTokens>("/auth/register-invitation", { method:"POST", body:JSON.stringify({token,displayName:name.trim(),password}) });
        await saveLoginTokens(tokens);
      } else {
        if (!user) await login(invite.email!, password);
        await api("/invitations/redeem", { method:"POST", body:JSON.stringify({token}) });
      }
      await finish();
    });
  }
  async function switchAccount() {
    await run(async () => {
      await savePendingInvitation(token); await logout();
      const next = await resolve(token);
      setMode(next.state === "VALID" ? invitationEntry(next) : "intro");
    });
  }
  if (loading) return <Loading />;
  const valid = invite?.state === "VALID";
  const mismatch = user && invite && !invitationMatches(invite,user);
  return <Screen><Brand /><Title>Seu convite para o Acolira</Title>
    {!invite ? <Loading /> : null}
    {invite && !valid ? <ErrorText message={invitationMessages[invite.state] ?? invitationMessages.UNAVAILABLE ?? "Convite indisponível."} /> : null}
    {valid ? <><Subtitle>{invite.senderName ? `${invite.senderName} convidou você.` : "Você recebeu um convite para o Acolira."}</Subtitle>
      <Text>{invite.type === "BETA" ? "Acesso profissional ao programa Beta." : "Ao aceitar, o profissional terá acesso aos registros permitidos pelo vínculo. O histórico anterior depende do seu consentimento."}</Text>
      <Text>{invite.email}</Text>
      {mismatch ? <Card><ErrorText message="A conta atual não corresponde ao convite." /><Button disabled={busy} onPress={() => void switchAccount()}>Trocar de conta</Button></Card> : null}
      {!user ? <Card>
        {mode === "intro" ? <>{!invite.hasAccount ? <Button disabled={busy} onPress={() => setMode("register")}>Criar minha conta</Button> : null}<Button disabled={busy} onPress={() => setMode("login")}>{invite.hasAccount ? "Entrar e aceitar convite" : "Já tenho uma conta"}</Button></> : <>
          {mode === "register" ? <Field label="Como podemos chamar você?" value={name} onChangeText={setName} maxLength={100} editable={!busy} /> : null}
          <Field label="Senha" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete={mode === "register" ? "new-password" : "current-password"} maxLength={128} editable={!busy} />
          <Button disabled={busy || !password || (mode === "register" && (!name.trim() || password.length < 12))} onPress={() => void submit()}>{mode === "register" ? "Criar minha conta" : "Entrar e aceitar convite"}</Button>
          <Button variant="secondary" disabled={busy} onPress={() => { setMode("intro"); setPassword(""); }}>Voltar</Button>
        </>}
      </Card> : null}
      {user && !mismatch ? <Button disabled={busy} onPress={() => void submit()}>Aceitar convite</Button> : null}
    </> : null}
    {error ? <ErrorText message={error} /> : null}
    {token && (!valid || error) ? <Button disabled={busy} onPress={() => void run(async () => { await resolve(token); })}>Tentar novamente</Button> : null}
    <Button variant="secondary" onPress={() => router.replace("/")}>Voltar ao Acolira</Button>
  </Screen>;
}
