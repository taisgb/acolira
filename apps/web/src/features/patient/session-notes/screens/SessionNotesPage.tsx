import { Header } from "@/shared/ui/Header";
import { SessionItems } from "./SessionItems";

/** Route composition for session notes; sharing and audio remain in SessionItems. */
export function SessionNotesPage() {
  return <>
    <Header eyebrow="PARA A PRÓXIMA CONVERSA" title="Próxima sessão" description="Um espaço para guardar o que você quer conversar." />
    <SessionItems />
  </>;
}
