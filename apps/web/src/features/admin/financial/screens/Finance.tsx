"use client";
import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./Finance.module.css";
import Link from "next/link";
import { money } from "@/shared/lib/utils";
import { Card } from "@/shared/ui/Card";
import { Header } from "@/shared/ui/Header";
import { Resource } from "@/shared/feedback/Resource";
import { useResource } from "@/shared/hooks/useResource";
import { Button } from "@/shared/ui/Button/Button";
export function Finance() {
  const data = useResource<Record<string, number>>("/admin/overview");
  const accessStats = [
    ["activePaidSubscriptions", "Assinaturas pagas"],
    ["currentTrials", "Em teste"],
    ["betaSubscriptions", "Programa Beta"],
    ["guestSubscriptions", "Plano Convidado"],
  ];
  return (
    <>
      <Header
        eyebrow="ADMINISTRAÇÃO"
        title="Visão financeira"
        description="Contratos e distribuição das contas por modalidade, sem dados sensíveis de pagamento."
        action={<Button variant="outline" onClick={data.reload}>Atualizar</Button>}
      />
      <Resource {...data} loadingVariant="stats">
        <div className={withStyles(viewStyles, "admin-finance-layout")}>
          <Card className={withStyles(viewStyles, "admin-finance-primary")}>
            <div className={withStyles(viewStyles, "eyebrow")}>RECEITA CONTRATADA</div>
            <span className={withStyles(viewStyles, "stat-label")}>MRR contratado</span>
            <strong>{money(data.data?.contractedMrrCents ?? 0)}</strong>
            <p>Valor mensal normalizado das assinaturas pagas ativas.</p>
          </Card>
          <div className={withStyles(viewStyles, "stats admin-stats admin-finance-access-stats")}>
            {accessStats.map(([key, label]) => (
              <Card className={withStyles(viewStyles, "stat admin-stat")} key={key}>
                <span className={withStyles(viewStyles, "stat-label")}>{label}</span>
                <strong>{data.data?.[key] ?? 0}</strong>
              </Card>
            ))}
          </div>
        </div>
        <section className={withStyles(viewStyles, "admin-finance-explainer")} aria-labelledby="admin-finance-explainer-title">
          <div>
            <h2 id="admin-finance-explainer-title">Como interpretar</h2>
            <p>O MRR contratado normaliza assinaturas anuais por mês. Não representa pagamentos recebidos, saldo disponível ou lucro. Beta, Convidado e períodos de teste não geram receita nesta estimativa.</p>
          </div>
          <div className={withStyles(viewStyles, "row admin-card-actions")}>
            <Button asChild><Link href="/admin/subscriptions">Gerenciar assinaturas</Link></Button>
            <Button asChild variant="outline"><Link href="/admin/plans">Consultar planos</Link></Button>
          </div>
        </section>
      </Resource>
    </>
  );
}
