"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card";
import { Header } from "@/shared/ui/Header";
import { Message } from "@/shared/ui/Message";
import { EmotionForm } from "@/features/patient/emotional-records/components/EmotionForm";

export function EmotionalRecordPage() {
  const [saved, setSaved] = useState(false);
  return (
    <div className="patient-focus-page">
      <Header eyebrow="UM MOMENTO PARA VOCÊ" title="Registrar emoção" description="Um passo de cada vez." />
      <Card className="emotion-flow-card">
        {saved ? (
          <div className="stack record-success">
            <Message>Registro salvo.</Message>
            <div className="row">
              <Button asChild><Link href="/app">Voltar para Hoje</Link></Button>
              <Button asChild variant="outline"><Link href="/app/historico">Ver histórico</Link></Button>
            </div>
          </div>
        ) : (
          <EmotionForm onSaved={() => setSaved(true)} />
        )}
      </Card>
    </div>
  );
}
