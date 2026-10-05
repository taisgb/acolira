import { useEffect } from "react";
import { Linking } from "react-native";
import { router } from "expo-router";
import { Loading } from "@/components/ui";
import { savePendingInvitation } from "@/lib/pending-actions";
import { invitationTokenFromUrl } from "@/lib/links";
export default function AcceptInvitationLink() {
  useEffect(() => {
    let active = true;
    void Linking.getInitialURL().then(async url => {
      const token = invitationTokenFromUrl(url);
      if (active && token) await savePendingInvitation(token);
      if (active) router.replace("/invite");
    });
    return () => { active = false; };
  }, []);
  return <Loading />;
}
