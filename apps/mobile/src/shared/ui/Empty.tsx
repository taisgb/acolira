import { Text } from "react-native";
import { Card } from "./Card";
import { styles } from "./styles";

export function Empty({ title, description }: { title: string; description: string }) {
  return <Card muted><Text style={styles.cardTitle}>{title}</Text><Text style={styles.muted}>{description}</Text></Card>;
}
