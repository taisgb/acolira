import type { Metadata } from "next";
import { LegalPage } from "../_components/LegalPage";

export const metadata: Metadata = { title: "Termos de Uso · Acolira" };

export default function TermosPage() {
  return (
    <LegalPage title="Termos de Uso" version="2026-12">
      <p>O texto completo dos Termos de Uso está em publicação. A versão aceita no cadastro fica registrada junto com a data do aceite.</p>
    </LegalPage>
  );
}
