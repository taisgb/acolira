"use client";
import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./Relationships.module.css";
import { useState } from "react";
import { CalendarDays } from "lucide-react";
import { api } from "@/lib/api";
import { dateTime } from "@/shared/lib/utils";
import type { Relationship } from "@/lib/types";
import { Button } from "@/shared/ui/Button/Button";
import { Empty } from "@/shared/ui/Empty";
import { ErrorText } from "@/shared/lib/error-text";
import { Header } from "@/shared/ui/Header";
import { Message } from "@/shared/ui/Message";
import { Resource } from "@/shared/feedback/Resource";
import { Status } from "@/shared/ui/Status";
import { useConfirmDialog } from "@/shared/hooks/useConfirmDialog";
import { useResource } from "@/shared/hooks/useResource";
export function Relationships({ embedded = false }: { embedded?: boolean }) {
  const data = useResource<Relationship[]>("/relationships?limit=100");
  const [error, setError] = useState("");
  const confirmation = useConfirmDialog();
  async function change(id: string, scope: string) {
    if (!(await confirmation.confirm({
      title: scope === "NONE" ? "Revogar acesso ao histórico anterior?" : "Compartilhar histórico anterior?",
      description: scope === "NONE"
        ? "O profissional deixará de acessar os registros anteriores ao início do vínculo."
        : "O período selecionado do seu histórico anterior ficará disponível conforme este consentimento.",
      confirmLabel: scope === "NONE" ? "Revogar acesso" : "Confirmar compartilhamento",
      destructive: scope === "NONE",
    }))) return;
    try {
      await api(
        `/relationships/${id}/history-consent`,
        scope === "NONE" ? "DELETE" : "PUT",
        scope === "NONE" ? undefined : { scope },
      );
      data.reload();
    } catch (e) {
      setError(ErrorText(e));
    }
  }
  async function end(id: string) {
    if (!(await confirmation.confirm({
      title: "Encerrar vínculo?",
      description: "O profissional perderá o acesso concedido pelo vínculo. Sua conta e seus registros serão preservados.",
      confirmLabel: "Encerrar vínculo",
      destructive: true,
    }))) return;
    try {
      await api(`/relationships/${id}/end`, "POST");
      window.dispatchEvent(new Event("acolira:relationship-changed"));
      data.reload();
    } catch (e) {
      setError(ErrorText(e));
    }
  }
  return (
    <>
      {!embedded && <Header
        eyebrow="VÍNCULOS E CONSENTIMENTOS"
        title="Meu acompanhamento"
        description="Você decide sobre o compartilhamento do seu histórico anterior."
      />}
      {error && <Message error>{error}</Message>}
      <section className={withStyles(viewStyles, "patient-relationships-list")} aria-label="Vínculos de acompanhamento">
        <Resource {...data} loadingVariant="list">
          {!data.data?.length ? (
            <Empty title="Seu espaço continua sendo seu">
              Você pode registrar emoções sem vínculo. Ao receber um convite de
              um profissional, abra o link enviado por e-mail.
            </Empty>
          ) : (
            data.data.map((r) => (
              <article className={withStyles(viewStyles, "entry relationship-item")} key={r.id}>
                <div className={withStyles(viewStyles, "row spread")}>
                  <h3>
                    <CalendarDays size={17} className={withStyles(viewStyles, "inline")} /> Vínculo
                    iniciado em {dateTime(r.startedAt)}
                  </h3>
                  <Status value={r.status} />
                </div>
                <p>
                  {new Date(r.historyAccessFrom).getUTCFullYear() <= 1
                    ? "Todo o histórico anterior está compartilhado."
                    : `Histórico acessível a partir de ${dateTime(r.historyAccessFrom)}.`}
                </p>
                {r.status === "ACTIVE" && (
                  <div className={withStyles(viewStyles, "row relationship-actions")}>
                    <label>
                      Compartilhar histórico anterior
                      <select
                        defaultValue=""
                        onChange={(e) => {
                          if (e.target.value) void change(r.id, e.target.value);
                          e.target.value = "";
                        }}
                      >
                        <option value="">Escolher período…</option>
                        <option value="NONE">
                          Somente a partir do vínculo
                        </option>
                        <option value="LAST_30_DAYS">
                          30 dias anteriores ao vínculo
                        </option>
                        <option value="LAST_90_DAYS">
                          90 dias anteriores ao vínculo
                        </option>
                        <option value="ALL_HISTORY">Todo o histórico</option>
                      </select>
                    </label>
                    <Button variant="outline" onClick={() => end(r.id)}>
                      Encerrar vínculo
                    </Button>
                  </div>
                )}
              </article>
            ))
          )}
        </Resource>
      </section>
      {confirmation.dialog}
    </>
  );
}
