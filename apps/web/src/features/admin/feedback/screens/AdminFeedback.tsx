"use client";

import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./AdminFeedback.module.css";
import { useMemo, useState } from "react";
import { Eye, MessageSquareText, ShieldCheck } from "lucide-react";
import { api } from "@/lib/api";
import type {
  FeedbackCategory,
  FeedbackStatus,
  ProductFeedbackItem,
} from "@/lib/types";
import { dateTime } from "@/shared/lib/utils";
import { Card } from "@/shared/ui/Card";
import { Empty } from "@/shared/ui/Empty";
import { ErrorText } from "@/shared/lib/error-text";
import { Header } from "@/shared/ui/Header";
import { Message } from "@/shared/ui/Message";
import { Pager } from "@/shared/ui/Pager";
import { Resource } from "@/shared/feedback/Resource";
import { Status } from "@/shared/ui/Status";
import { Button } from "@/shared/ui/Button/Button";
import { RevealFeedbackDialog } from "../components/RevealFeedbackDialog";
import { RetentionSimulation } from "../components/RetentionSimulation";
import { formatPurgeDate } from "../retention";
import { useResource } from "@/shared/hooks/useResource";

const categoryLabels: Record<FeedbackCategory, string> = {
  BUG: "Erro",
  CONFUSING: "Algo confuso",
  SUGGESTION: "Sugestão",
  POSITIVE: "Ponto positivo",
  OTHER: "Outro",
};

const statusOptions: { value: FeedbackStatus; label: string }[] = [
  { value: "NEW", label: "Novo" },
  { value: "REVIEWING", label: "Em análise" },
  { value: "PLANNED", label: "Planejado" },
  { value: "RESOLVED", label: "Resolvido" },
  { value: "REJECTED", label: "Não será implementado" },
];

export function AdminFeedback() {
  const [status, setStatus] = useState<"" | FeedbackStatus>("");
  const [category, setCategory] = useState<"" | FeedbackCategory>("");
  const [role, setRole] = useState<"" | "PATIENT" | "PSYCHOLOGIST">("");
  const [offset, setOffset] = useState(0);
  const [busyId, setBusyId] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [revealId, setRevealId] = useState("");

  const path = useMemo(() => {
    const query = new URLSearchParams({ limit: "20", offset: String(offset) });
    if (status) query.set("status", status);
    if (category) query.set("category", category);
    if (role) query.set("role", role);
    return `/admin/feedback?${query.toString()}`;
  }, [status, category, role, offset]);

  const data = useResource<ProductFeedbackItem[]>(path);

  function resetPage() {
    setOffset(0);
    setMessage("");
    setError("");
  }

  async function updateStatus(item: ProductFeedbackItem, next: FeedbackStatus) {
    if (next === item.status) return;
    setBusyId(item.id);
    setMessage("");
    setError("");
    try {
      await api(`/admin/feedback/${item.id}`, "PATCH", { status: next });
      setMessage("Status do feedback atualizado.");
      data.reload();
    } catch (e) {
      setError(ErrorText(e));
    } finally {
      setBusyId("");
    }
  }

  return (
    <>
      <Header
        eyebrow="ADMINISTRAÇÃO"
        title="Feedback do beta"
        description="Retornos enviados por pacientes e profissionais durante o uso da plataforma."
      />

      <div className={withStyles(viewStyles, "stack admin-feedback-stack")}>
        <Card className={withStyles(viewStyles, "admin-feedback-filters")}>
          <div className={withStyles(viewStyles, "admin-feedback-filter-heading")}>
            <div>
              <h2>Filtrar retornos</h2>
              <p>Use os filtros para priorizar erros, dúvidas de uso e sugestões.</p>
            </div>
            <MessageSquareText aria-hidden="true" />
          </div>
          <div className={withStyles(viewStyles, "admin-feedback-filter-grid")}>
            <label>
              Status
              <select
                value={status}
                onChange={(event) => {
                  setStatus(event.target.value as "" | FeedbackStatus);
                  resetPage();
                }}
              >
                <option value="">Todos</option>
                {statusOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Categoria
              <select
                value={category}
                onChange={(event) => {
                  setCategory(event.target.value as "" | FeedbackCategory);
                  resetPage();
                }}
              >
                <option value="">Todas</option>
                {(Object.keys(categoryLabels) as FeedbackCategory[]).map((value) => (
                  <option key={value} value={value}>
                    {categoryLabels[value]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Perfil
              <select
                value={role}
                onChange={(event) => {
                  setRole(event.target.value as "" | "PATIENT" | "PSYCHOLOGIST");
                  resetPage();
                }}
              >
                <option value="">Todos</option>
                <option value="PATIENT">Paciente</option>
                <option value="PSYCHOLOGIST">Profissional</option>
              </select>
            </label>
          </div>
        </Card>

        <Message>
          <span className={withStyles(viewStyles, "admin-feedback-privacy-message")}>
            <ShieldCheck size={17} aria-hidden="true" />
            Este espaço é operacional e mostra apenas dados estruturados. O texto livre pode conter conteúdo sensível e só é aberto de forma excepcional, com motivo, e o acesso fica registrado.
          </span>
        </Message>

        <RetentionSimulation />

        {message && <Message>{message}</Message>}
        {error && <Message error>{error}</Message>}

        <Resource {...data} loadingVariant="list">
          {data.data?.length === 0 ? (
            <Empty title="Nenhum feedback encontrado">
              Não há retornos que correspondam aos filtros selecionados.
            </Empty>
          ) : (
            <div className={withStyles(viewStyles, "admin-feedback-list")}>
              {data.data?.map((item) => (
                <Card className={withStyles(viewStyles, "admin-feedback-item")} key={item.id}>
                  <div className={withStyles(viewStyles, "admin-feedback-item-header")}>
                    <div className={withStyles(viewStyles, "admin-feedback-badges")}>
                      <span className={withStyles(viewStyles, "badge")}>{categoryLabels[item.category]}</span>
                      <Status value={item.userRole} />
                      <Status value={item.status} />
                    </div>
                    <span className={withStyles(viewStyles, "admin-feedback-date")}>{dateTime(item.createdAt)}</span>
                  </div>

                  {item.hasMessage && (
                    <div>
                      <Button type="button" variant="outline" onClick={() => setRevealId(item.id)}>
                        <Eye size={16} aria-hidden="true" /> Ver relato
                      </Button>
                    </div>
                  )}

                  <div className={withStyles(viewStyles, "admin-feedback-meta")}>
                    <span>
                      <strong>Tela:</strong> {item.route || "Não informada"}
                    </span>
                    <span>
                      <strong>Versão:</strong> {item.clientVersion || "Não informada"}
                    </span>
                    <span>
                      <strong>Contato:</strong> {item.contactAllowed ? "Autorizado" : "Não autorizado"}
                    </span>
                    {formatPurgeDate(item.purgeDueAt) && (
                      <span>
                        <strong>Remoção prevista (simulação):</strong> {formatPurgeDate(item.purgeDueAt)}
                      </span>
                    )}
                  </div>

                  <div className={withStyles(viewStyles, "admin-feedback-status-control")}>
                    <label>
                      Status do retorno
                      <select
                        aria-label={`Status do feedback ${item.id}`}
                        value={item.status}
                        disabled={busyId === item.id}
                        onChange={(event) =>
                          void updateStatus(item, event.target.value as FeedbackStatus)
                        }
                      >
                        {statusOptions.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </Card>
              ))}
            </div>
          )}
          <Pager
            offset={offset}
            count={data.data?.length || 0}
            onChange={setOffset}
          />
        </Resource>
      </div>
      {revealId && <RevealFeedbackDialog feedbackId={revealId} onClose={() => setRevealId("")} />}
    </>
  );
}
