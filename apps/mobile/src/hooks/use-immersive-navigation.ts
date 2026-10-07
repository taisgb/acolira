import { useEffect } from "react";
import { AppState, Platform } from "react-native";
import { NavigationBar } from "expo-navigation-bar";

function applyImmersive(enabled: boolean) {
  if (Platform.OS !== "android") return;

  try {
    NavigationBar.setHidden(enabled);
  } catch {

  }
}

export function useImmersiveNavigation(enabled: boolean) {
  useEffect(() => {
    if (Platform.OS !== "android") return;

    let mounted = true;

    applyImmersive(enabled);

    const subscription = AppState.addEventListener("change", (state) => {
      if (mounted && state === "active") {
        applyImmersive(enabled);
      }
    });

    return () => {
      mounted = false;
      subscription.remove();
      applyImmersive(false);
    };
  }, [enabled]);
}
