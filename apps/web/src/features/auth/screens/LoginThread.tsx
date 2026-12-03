import styles from "./LoginThread.module.css";

export type LoginThreadItem = { title: string; detail: string; accent?: boolean };

/**
 * Ilustração do painel do login: lista de passos com o que o produto faz de verdade.
 * É estática, não carrega dados e fica fora da leitura de tela.
 */
export function LoginThread({ items }: { items: readonly LoginThreadItem[] }) {
  return (
    <ol className={styles.thread} aria-hidden="true">
      {items.map((item) => (
        <li key={item.title} className={`${styles.item} ${item.accent ? styles.next : ""}`.trim()}>
          <span className={styles.node} />
          <span className={styles.text}><strong>{item.title}</strong><span>{item.detail}</span></span>
        </li>
      ))}
    </ol>
  );
}
