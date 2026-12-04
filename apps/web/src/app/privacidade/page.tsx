import type { Metadata } from "next";
import { LegalPage } from "../_components/LegalPage";

export const metadata: Metadata = { title: "Política de Privacidade · Acolira" };

export default function PrivacidadePage() {
  return (
    <LegalPage title="Política de Privacidade" version="2026-12">
      <p>O texto completo da Política de Privacidade está em publicação. A versão aceita no cadastro fica registrada junto com a data do aceite.</p>
    </LegalPage>
  );
}
