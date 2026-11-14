"use client";
import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./AdminHome.module.css";
import Link from "next/link";
import { money } from "@/shared/lib/utils";
import { Card } from "@/shared/ui/Card";
import { Header } from "@/shared/ui/Header";
import { Message } from "@/shared/ui/Message";
import { Resource } from "@/shared/feedback/Resource";
import { useResource } from "@/shared/hooks/useResource";
export function AdminHome() {
  const data = useResource<Record<string, number | string>>("/admin/overview");
  const accountStats = [
    ["psychologists", "Profissionais"],
    ["patients", "Pacientes"],
    ["activeRelationships", "Vínculos ativos"],
  ];
  const accessStats = [
    ["currentTrials", "Em teste"],
    ["betaSubscriptions", "Participantes Beta"],
    ["activePaidSubscriptions", "Assinaturas pagas"],
  ];

  return (
    <>
      <Header
        eyebrow="ADMINISTRAÇÃO"
        title="Visão geral"
        description="Indicadores operacionais da plataforma, sem exposição de conteúdo clínico."
      />
      <Resource {...data} loadingVariant="stats">
        <div className={withStyles(viewStyles, "admin-overview-stack")}>
          <section className={withStyles(viewStyles, "admin-overview-section")} aria-labelledby="admin-accounts-title">
            <div className={withStyles(viewStyles, "admin-overview-heading")}>
              <div>
                <div className={withStyles(viewStyles, "eyebrow")}>GESTÃO</div>
                <h2 id="admin-accounts-title">Contas e vínculos</h2>
              </div>
              <Link href="/admin/users" className={withStyles(viewStyles, "text-link")}>Gerenciar pessoas</Link>
            </div>
            <div className={withStyles(viewStyles, "stats admin-stats admin-stats-primary")}>
              {accountStats.map(([key, label]) => (
                <Card className={withStyles(viewStyles, "stat admin-stat")} key={key}>
                  <span className={withStyles(viewStyles, "stat-label")}>{label}</span>
                  <strong>{data.data?.[key] ?? "—"}</strong>
                </Card>
              ))}
            </div>
          </section>

          <section className={withStyles(viewStyles, "admin-overview-section")} aria-labelledby="admin-access-title">
            <div className={withStyles(viewStyles, "admin-overview-heading")}>
              <div>
                <div className={withStyles(viewStyles, "eyebrow")}>ACESSO E RECEITA</div>
                <h2 id="admin-access-title">Assinaturas e acessos</h2>
              </div>
              <Link href="/admin/subscriptions" className={withStyles(viewStyles, "text-link")}>Gerenciar assinaturas</Link>
            </div>
            <div className={withStyles(viewStyles, "admin-overview-finance-grid")}>
              <div className={withStyles(viewStyles, "stats admin-stats admin-stats-access")}>
                {accessStats.map(([key, label]) => (
                  <Card className={withStyles(viewStyles, "stat admin-stat")} key={key}>
                    <span className={withStyles(viewStyles, "stat-label")}>{label}</span>
                    <strong>{data.data?.[key] ?? "—"}</strong>
                  </Card>
                ))}
              </div>
              <Card className={withStyles(viewStyles, "admin-mrr-card")}>
                <span className={withStyles(viewStyles, "stat-label")}>MRR contratado</span>
                <strong>{money(Number(data.data?.contractedMrrCents || 0))}</strong>
                <small>Valor mensal normalizado dos contratos ativos. Não equivale à receita recebida.</small>
                <Link href="/admin/financeiro" className={withStyles(viewStyles, "text-link")}>Ver visão financeira</Link>
              </Card>
            </div>
          </section>
        </div>
      </Resource>
      <Message>
        O painel administrativo é operacional e não dá acesso aos registros emocionais, conteúdos de Sessão ou áudios dos pacientes.
      </Message>
    </>
  );
}
