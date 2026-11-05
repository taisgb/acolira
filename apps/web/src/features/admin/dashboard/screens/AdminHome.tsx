"use client";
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
        <div className="admin-overview-stack">
          <section className="admin-overview-section" aria-labelledby="admin-accounts-title">
            <div className="admin-overview-heading">
              <div>
                <div className="eyebrow">GESTÃO</div>
                <h2 id="admin-accounts-title">Contas e vínculos</h2>
              </div>
              <Link href="/admin/users" className="text-link">Gerenciar pessoas</Link>
            </div>
            <div className="stats admin-stats admin-stats-primary">
              {accountStats.map(([key, label]) => (
                <Card className="stat admin-stat" key={key}>
                  <span className="stat-label">{label}</span>
                  <strong>{data.data?.[key] ?? "—"}</strong>
                </Card>
              ))}
            </div>
          </section>

          <section className="admin-overview-section" aria-labelledby="admin-access-title">
            <div className="admin-overview-heading">
              <div>
                <div className="eyebrow">ACESSO E RECEITA</div>
                <h2 id="admin-access-title">Assinaturas e acessos</h2>
              </div>
              <Link href="/admin/subscriptions" className="text-link">Gerenciar assinaturas</Link>
            </div>
            <div className="admin-overview-finance-grid">
              <div className="stats admin-stats admin-stats-access">
                {accessStats.map(([key, label]) => (
                  <Card className="stat admin-stat" key={key}>
                    <span className="stat-label">{label}</span>
                    <strong>{data.data?.[key] ?? "—"}</strong>
                  </Card>
                ))}
              </div>
              <Card className="admin-mrr-card">
                <span className="stat-label">MRR contratado</span>
                <strong>{money(Number(data.data?.contractedMrrCents || 0))}</strong>
                <small>Valor mensal normalizado dos contratos ativos. Não equivale à receita recebida.</small>
                <Link href="/admin/financeiro" className="text-link">Ver visão financeira</Link>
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
