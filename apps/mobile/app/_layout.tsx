import { useEffect, useRef } from "react";
import { Linking } from "react-native";
import { router, Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { AuthProvider } from "@/providers/auth-provider";
import { observeNotificationNavigation } from "@/lib/notifications";
import { savePendingInvitation } from "@/lib/pending-actions";
import { invitationTokenFromUrl } from "@/lib/links";
import { colors } from "@/theme/tokens";

function DeepLinkObserver() {
  const lastToken = useRef<string | null>(null);
  useEffect(() => {
    let active = true;
    const handle = async (url: string) => {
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
  useEffect(() => observeNotificationNavigation((route) => router.push(route as never)), []);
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
