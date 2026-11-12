import type { PropsWithChildren } from "react";
import { Text } from "react-native";
import { styles } from "./styles";

export function Title({ children }: PropsWithChildren) {
  return <Text style={styles.title}>{children}</Text>;
}
