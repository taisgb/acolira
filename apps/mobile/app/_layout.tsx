import { useEffect } from "react";
import { Linking } from "react-native";
import { router, Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as Notifications from "expo-notifications";
import { AuthProvider } from "@/providers/auth-provider";
import { safeNotificationRoute } from "@/lib/notifications";
import { savePendingInvitation } from "@/lib/pending-actions";
import { colors } from "@/theme/tokens";

import { invitationTokenFromUrl } from "@/lib/links";
function DeepLinkObserver() {
  useEffect(() => {
    let active = true;
    const handle = async (url: string) => {
      const token = invitationTokenFromUrl(url);
      if (!token || !active) return;
      await savePendingInvitation(token);
      if (active) router.replace("/invite");
    };
    void Linking.getInitialURL().then(async url => { if (url) await handle(url); }).catch(() => undefined);
    const subscription = Linking.addEventListener("url", event => { void handle(event.url); });
    return () => { active = false; subscription.remove(); };
  }, []);
  return null;
}

function NotificationNavigationObserver() {
  useEffect(() => {
    const redirect = (notification: Notifications.Notification) => {
      const route = safeNotificationRoute(notification.request.content.data?.url);
      if (route) router.push(route as never);
    };
    const previous = Notifications.getLastNotificationResponse();
    if (previous?.notification) redirect(previous.notification);
    const subscription = Notifications.addNotificationResponseReceivedListener(response => redirect(response.notification));
    return () => subscription.remove();
  }, []);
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
