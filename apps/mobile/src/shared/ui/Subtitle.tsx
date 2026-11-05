import type { PropsWithChildren } from "react";
import { Text } from "react-native";
import { styles } from "./styles";

export function Subtitle({ children }: PropsWithChildren) {
  return <Text style={styles.subtitle}>{children}</Text>;
}
