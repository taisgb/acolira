"use client";
import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./ArtifactsList.module.css";
import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Archive, Layers3, Play } from "lucide-react";
import { api } from "@/lib/api";
import { fieldLabel } from "@/features/therapeutic-tools/model/tool-runtime";
import type { ToolArtifact, ToolSession } from "@/lib/types";
import { Button } from "@/shared/ui/Button/Button";
import { Empty } from "@/shared/ui/Empty";
import { ErrorText } from "@/shared/lib/error-text";
import { Message } from "@/shared/ui/Message";
import { Resource } from "@/shared/feedback/Resource";
import { Status } from "@/shared/ui/Status";

function renderArtifactValue(value: unknown): ReactNode {
  if (value === null || value === undefined || value === "") return <span className={withStyles(viewStyles, "artifact-empty-value")}>—</span>;
  if (typeof value === "boolean") return value ? "Sim" : "Não";
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (Array.isArray(value)) {
    if (!value.length) return <span className={withStyles(viewStyles, "artifact-empty-value")}>—</span>;
    return <ul className={withStyles(viewStyles, "artifact-value-list")}>{value.map((item, index) => <li key={index}>{renderArtifactValue(item)}</li>)}</ul>;
  }
  if (typeof value === "object") {
    return (
      <dl className={withStyles(viewStyles, "artifact-nested-fields")}>
        {Object.entries(value as Record<string, unknown>).filter(([key]) => key !== "id").map(([key, nested]) => (
          <div key={key}><dt>{fieldLabel(key)}</dt><dd>{renderArtifactValue(nested)}</dd></div>
        ))}
      </dl>
    );
  }
  return String(value);
}

function ArtifactContent({ content }: { content: Record<string, unknown> | null }) {
  const entries = Object.entries(content || {});
  if (!entries.length) return <p className={withStyles(viewStyles, "hint")}>Este material não possui conteúdo adicional para exibição.</p>;
  return (
    <dl className={withStyles(viewStyles, "artifact-fields")}>
      {entries.map(([key, value]) => (
        <div key={key}><dt>{fieldLabel(key)}</dt><dd>{renderArtifactValue(value)}</dd></div>
      ))}
    </dl>
  );
}

export function ArtifactsList({ resource, canArchive = false }: { resource: { data: ToolArtifact[] | null; error: string; loading: boolean; reload: () => void }; canArchive?: boolean }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const router = useRouter();
  async function archive(id: string) {
    try { await api(`/tool-artifacts/${id}/archive`, "POST"); resource.reload(); }
    catch (e) { setError(ErrorText(e)); }
  }
  async function startFromArtifact(a: ToolArtifact, replace = false) {
    setBusy(a.id + (replace ? ":replace" : ":use")); setError("");
    try {
      const session = await api<ToolSession>("/tool-sessions", "POST", {
        toolVersionId: a.session.toolVersionId,
        assignmentId: a.session.assignmentId,
        ...(replace ? { replaceArtifactId: a.id } : { artifactVersionId: a.versionId }),
      }, { "idempotency-key": crypto.randomUUID() });
      router.push(`/app/ferramentas/sessoes/${session.id}`);
    } catch (e) { setError(ErrorText(e)); }
    finally { setBusy(""); }
  }
  return (
    <section className={withStyles(viewStyles, "tool-artifacts-section")} aria-labelledby="tool-artifacts-title">
      <div className={withStyles(viewStyles, "professional-tool-section-heading tool-artifacts-heading")}>
        <div>
          <div className={withStyles(viewStyles, "eyebrow")}>MATERIAIS</div>
          <h2 id="tool-artifacts-title">Cartões e materiais salvos</h2>
          <p>Conteúdos gerados pelas ferramentas para consulta posterior.</p>
        </div>
        <Layers3 size={19} aria-hidden="true" />
      </div>
      {error && <Message error>{error}</Message>}
      <Resource {...resource} loadingVariant="list">
        {!resource.data?.length ? <Empty title="Nenhum material salvo">Algumas ferramentas podem gerar materiais para consulta posterior.</Empty> : (
          <div className={withStyles(viewStyles, "artifact-list")}>
            {resource.data.map((a) => (
              <article className={withStyles(viewStyles, "artifact-item")} key={a.id}>
                <div className={withStyles(viewStyles, "artifact-item-heading")}>
                  <div><strong>{a.session.definition.name}</strong><small>Material salvo</small></div>
                  <Status value={a.status} />
                </div>
                <ArtifactContent content={a.session.artifactContent} />
                {canArchive && a.status === "ACTIVE" && (
                  <div className={withStyles(viewStyles, "artifact-actions")}>
                    <Button variant="outline" size="sm" disabled={Boolean(busy)} onClick={() => startFromArtifact(a)}><Play /> Usar material</Button>
                    <Button variant="outline" size="sm" disabled={Boolean(busy)} onClick={() => startFromArtifact(a, true)}>Criar nova versão</Button>
                    <Button variant="ghost" size="sm" disabled={Boolean(busy)} onClick={() => archive(a.id)}><Archive /> Arquivar</Button>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </Resource>
    </section>
  );
}
