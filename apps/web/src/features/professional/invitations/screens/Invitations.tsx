"use client";

import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./Invitations.module.css";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { ArrowRight, Mail, Plus, Search, Send, ShieldCheck, X } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { Invitation } from "@/lib/types";
import { dateTime } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/Button/Button";
import { Empty } from "@/shared/ui/Empty";
import { ErrorText } from "@/shared/lib/error-text";
import { Loading } from "@/shared/ui/Loading";
import { Message } from "@/shared/ui/Message";
import { Pager } from "@/shared/ui/Pager";
import { useConfirmDialog } from "@/shared/hooks/useConfirmDialog";
import { useResource } from "@/shared/hooks/useResource";

type StatusFilter = "ALL" | Invitation["status"];
type SortOrder = "RECENT" | "OLDEST";
const PAGE_SIZE = 20;
const statusLabels: Record<Invitation["status"], string> = {
  PENDING: "Aguardando aceite", ACCEPTED: "Aceito", EXPIRED: "Expirado", CANCELED: "Cancelado",
};

function displayDate(value: string) {
  return dateTime(value);
}

export function Invitations() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [offset, setOffset] = useState(0);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [sort, setSort] = useState<SortOrder>("RECENT");
  const confirmation = useConfirmDialog();
  const invitationData = useResource<Invitation[]>(`/invitations?${new URLSearchParams({limit:String(PAGE_SIZE),offset:String(offset),search:search.trim().toLowerCase(),status:statusFilter,sort})}`);
  const list = invitationData;

  const rows = list.data ?? [];

  async function sendInvitation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError(""); setErrorCode(null); setNotice("");
    try {
      await api("/invitations", "POST", { email: email.trim().toLowerCase() });
      setNotice("Convite criado e encaminhado para envio por e-mail.");
      setEmail(""); setOffset(0); setSearch(""); setStatusFilter("ALL"); setSort("RECENT");
      invitationData.reload();
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorCode(err.code);
        if (err.code === "PATIENT_LIMIT_REACHED") {
          setError("Você atingiu o limite de pacientes ativos do seu plano. Para convidar outra pessoa, encerre um vínculo que não esteja mais em acompanhamento ou consulte seu plano e assinatura.");
        } else if (err.code === "VALIDATION_ERROR" && err.status === 400) {
          setError("Não foi possível validar o convite. Confira se o e-mail foi preenchido corretamente.");
        } else if (err.code === "INVITATION_ALREADY_PENDING") {
          setError("Já existe um convite pendente para esse e-mail. Aguarde o aceite ou cancele o convite antes de enviar outro."); invitationData.reload();
        } else if (err.code === "RELATIONSHIP_ALREADY_ACTIVE") {
          setError("Este paciente já possui um vínculo ativo com sua conta. Consulte a lista de pacientes.");
        } else {
          setError(ErrorText(err));
        }
      } else {
        setErrorCode(null);
        setError(ErrorText(err));
      }
    } finally { setBusy(false); }
  }
  async function cancelInvitation(item: Invitation) {
    const confirmed = await confirmation.confirm({
      title: "Cancelar convite?",
      description: `O convite enviado para ${item.email} deixará de poder ser utilizado. Essa ação não remove contas nem vínculos já aceitos.`,
      confirmLabel: "Cancelar convite", destructive: true,
    });
    if (!confirmed) return;
    try { setError(""); await api(`/invitations/${item.id}`, "DELETE"); invitationData.reload(); setNotice("Convite cancelado."); }
    catch (err) { setError(ErrorText(err)); }
  }
  function prepareNewInvite(item: Invitation) {
    setEmail(item.email);
    setNotice("Confira os dados no formulário e envie um novo convite, se desejar.");
    document.getElementById("invite-email")?.focus();
  }

  return <div className={withStyles(viewStyles, "professional-invites")} id="convites-conteudo">
    <header className={withStyles(viewStyles, "professional-invites-hero")}>
      <div className={withStyles(viewStyles, "professional-invites-hero-art")} aria-hidden="true" />
      <div className={withStyles(viewStyles, "professional-invites-hero-copy")}>
        <span className={withStyles(viewStyles, "eyebrow")}>ESPAÇO PROFISSIONAL</span>
        <h1>Convites</h1>
        <p>Convide seus pacientes por e-mail e acompanhe cada convite enviado.</p>
      </div>
    </header>

    <section className={withStyles(viewStyles, "professional-invites-form-card")} aria-labelledby="invite-create-title">
      <div className={withStyles(viewStyles, "professional-invites-form-pane")}>
        <h2 id="invite-create-title">Enviar novo convite</h2>
        <p>Informe o e-mail do paciente. Ele informará o próprio nome ao criar a conta.</p>
        <form className={withStyles(viewStyles, "professional-invites-form")} onSubmit={sendInvitation}>
          <label htmlFor="invite-email">E-mail do paciente <span className={withStyles(viewStyles, "professional-invites-required")}>*</span></label>
          <div className={withStyles(viewStyles, "professional-invites-form-bottom")}>
            <div className={withStyles(viewStyles, "professional-invites-input-with-icon")}><Mail aria-hidden="true" size={18}/><input id="invite-email" name="email" type="email" required value={email} onChange={e=>setEmail(e.target.value)} autoComplete="off" placeholder="paciente@exemplo.com" /></div>
            <Button type="submit" disabled={busy}><Send size={16} aria-hidden="true"/>{busy ? "Enviando…" : "Enviar convite"}</Button>
          </div>
          {notice && <Message>{notice}</Message>}
          {error && <Message error>{error}{errorCode === "PATIENT_LIMIT_REACHED" && <> <Link href="/app/assinatura" className={withStyles(viewStyles, "text-link")}>Ver plano e assinatura</Link></>}</Message>}
        </form>
      </div>
      <aside className={withStyles(viewStyles, "professional-invites-steps")} aria-label="Como funciona o convite">
        <h3><ShieldCheck size={18} aria-hidden="true"/> O que acontece depois?</h3>
        <ol>
          <li><span>1</span>O paciente recebe o convite no e-mail informado.</li>
          <li><span>2</span>Se não tiver conta, ele se cadastra gratuitamente e confirma seu nome.</li>
          <li><span>3</span>O vínculo é criado quando o paciente aceita o convite.</li>
        </ol>
      </aside>
    </section>

    <section className={withStyles(viewStyles, "professional-invites-history")} aria-labelledby="invite-history-title">
      <div className={withStyles(viewStyles, "professional-invites-history-head")}>
        <div><h2 id="invite-history-title">Convites enviados</h2><p>Acompanhe os status e gerencie os convites pendentes.</p></div>
        <button type="button" className={withStyles(viewStyles, "professional-invites-refresh")} onClick={invitationData.reload}>Atualizar</button>
      </div>
      <div className={withStyles(viewStyles, "professional-invites-toolbar")}>
        <label className={withStyles(viewStyles, "professional-invites-search")}><Search size={17} aria-hidden="true"/><span className={withStyles(viewStyles, "sr-only")}>Buscar convite por e-mail</span><input value={search} onChange={e=>{setSearch(e.target.value);setOffset(0);}} placeholder="Buscar por e-mail" /></label>
        <label className={withStyles(viewStyles, "professional-invites-select")}><span className={withStyles(viewStyles, "sr-only")}>Filtrar status</span><select value={statusFilter} onChange={e=>{setStatusFilter(e.target.value as StatusFilter);setOffset(0);}}><option value="ALL">Todos os status</option><option value="PENDING">Aguardando aceite</option><option value="ACCEPTED">Aceitos</option><option value="EXPIRED">Expirados</option><option value="CANCELED">Cancelados</option></select></label>
        <label className={withStyles(viewStyles, "professional-invites-select")}><span className={withStyles(viewStyles, "sr-only")}>Ordenação</span><select value={sort} onChange={e=>{setSort(e.target.value as SortOrder);setOffset(0);}}><option value="RECENT">Mais recentes</option><option value="OLDEST">Mais antigos</option></select></label>
      </div>
      {list.error && <Message error>{list.error} <button type="button" className={withStyles(viewStyles, "professional-invites-refresh")} onClick={list.reload}>Tentar novamente</button></Message>}
      {list.loading && !list.data ? <Loading variant="list"/> : rows.length === 0 ? <Empty title={list.data?.length ? "Nenhum convite corresponde aos filtros" : "Nenhum convite enviado"}>Ajuste os filtros ou envie o primeiro convite por e-mail.</Empty> : <div className={withStyles(viewStyles, "professional-invites-list")}>
        <div className={withStyles(viewStyles, "professional-invites-columns")} aria-hidden="true"><span>E-MAIL</span><span>ÚLTIMA ATUALIZAÇÃO</span><span>STATUS ATUAL</span><span>AÇÕES</span></div>
        {rows.map(item => <article className={withStyles(viewStyles, "professional-invites-row")} key={item.email}>
          <div className={withStyles(viewStyles, "professional-invites-recipient")}><span className={withStyles(viewStyles, "professional-invites-avatar")} aria-hidden="true">{item.email.slice(0,1).toLocaleUpperCase("pt-BR")}</span><div><span>{item.email}</span></div></div>
          <div className={withStyles(viewStyles, "professional-invites-dates")}><span>{displayDate(item.updatedAt)}</span>{item.status === "PENDING" && <small>Expira em {displayDate(item.expiresAt)}</small>}</div>
          <div><span className={withStyles(viewStyles, `professional-invites-status is-${item.status.toLowerCase()}`)}>{statusLabels[item.status]}</span></div>
          <div className={withStyles(viewStyles, "professional-invites-row-actions")}>
            {!item.patientId && item.status === "PENDING" ? <button type="button" className={withStyles(viewStyles, "professional-invites-cancel")} onClick={()=>void cancelInvitation(item)}><X size={14} aria-hidden="true"/> Cancelar</button>
            : item.patientId ? <Link href={`/app/pacientes/${item.patientId}`} className={withStyles(viewStyles, "professional-invites-action")}>Ver paciente <ArrowRight size={14} aria-hidden="true"/></Link>
            : <button type="button" className={withStyles(viewStyles, "professional-invites-action")} onClick={()=>prepareNewInvite(item)}><Plus size={14} aria-hidden="true"/> Novo convite</button>}
          </div>
        </article>)}
      </div>}
      <div className={withStyles(viewStyles, "professional-invites-footer")}><p>Uma linha por e-mail. Busca, filtros e ordenação consideram todos os destinatários.</p><Pager offset={offset} count={list.data?.length ?? 0} onChange={setOffset}/></div>
    </section>
    {confirmation.dialog}
  </div>;
}
