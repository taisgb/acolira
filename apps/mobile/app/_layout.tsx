import { useEffect, useRef } from "react";
import { Linking } from "react-native";
import { router, Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { AuthProvider, useAuth } from "@/providers/auth-provider";
import { observeNotificationNavigation } from "@/lib/notifications";
import { savePendingInvitation } from "@/lib/pending-actions";
import { invitationTokenFromUrl } from "@/lib/links";
import { acceptEmailChangeUrl } from "@/features/account/email-change/model/pending-token";
import { colors } from "@/theme/tokens";

function DeepLinkObserver() {
  const lastToken = useRef<string | null>(null);
  useEffect(() => {
    let active = true;
    const handle = async (url: string) => {
      // Troca de e-mail: token só em memória; a tela de confirmação exige toque explícito.
      if (acceptEmailChangeUrl(url)) { if (active) router.replace("/confirm-email-change"); return; }
      const token = invitationTokenFromUrl(url);
      if (!token || !active || token === lastToken.current) return;
      lastToken.current = token;
      await savePendingInvitation(token);
      if (active) router.replace("/invite");
    };
    void Linking.getInitialURL().then(async (url) => { if (url) await handle(url); }).catch(() => undefined);
    const subscription = Linking.addEventListener("url", (event) => { void handle(event.url); });
    return () => { active = false; subscription.remove(); };
  }, []);
  return null;
}

function NotificationNavigationObserver() {
  const { user, loading } = useAuth();
  useEffect(() => {
    if(loading || !user)return;
    const prefix=user.role==='PATIENT'?'/(patient)/':'/(psychologist)/';
    return observeNotificationNavigation((route)=>{if(route.startsWith(prefix))router.push(route as never);});
  }, [loading,user?.id,user?.role]);
  return null;
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <DeepLinkObserver />
      <NotificationNavigationObserver />
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />
    </AuthProvider>
  );
}
