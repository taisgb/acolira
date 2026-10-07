import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

function fire(effect: () => Promise<void>) {
  if (Platform.OS === "web") return;
  void effect().catch(() => undefined);
}

export function hapticSelection() {
  fire(() => Haptics.selectionAsync());
}

export function hapticImpact(style: "light" | "medium" = "light") {
  fire(() =>
    Haptics.impactAsync(
      style === "medium"
        ? Haptics.ImpactFeedbackStyle.Medium
        : Haptics.ImpactFeedbackStyle.Light,
    ),
  );
}

export function hapticSuccess() {
  fire(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
}

export function hapticWarning() {
  fire(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning));
}

export function hapticError() {
  fire(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error));
}
