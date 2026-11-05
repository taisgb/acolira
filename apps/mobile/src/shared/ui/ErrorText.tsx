import { Text } from "react-native";
import { styles } from "./styles";

export function ErrorText({ message }: { message: string }) {
  return <Text accessibilityRole="alert" style={styles.error}>{message}</Text>;
}
