import type { PropsWithChildren } from "react";
import { View } from "react-native";
import { styles } from "./styles";

export function Card({ children, muted = false }: PropsWithChildren<{ muted?: boolean }>) {
  return <View style={[styles.card, muted && styles.cardMuted]}>{children}</View>;
}
