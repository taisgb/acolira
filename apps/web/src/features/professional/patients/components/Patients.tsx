"use client";
import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./Patients.module.css";
import Link from "next/link";
import { useState } from "react";
import {
  ArrowRight,
  Plus,
  Search,
} from "lucide-react";
import type {
  Patient,
} from "@/lib/types";
import { Button } from "@/shared/ui/Button/Button";
import { Empty } from "@/shared/ui/Empty";
import { Message } from "@/shared/ui/Message";
import { Pager } from "@/shared/ui/Pager";
import { Resource } from "@/shared/feedback/Resource";
import { useResource } from "@/shared/hooks/useResource";
import { PatientPhotoBadge } from "./PatientPhotoBadge";
export { ProfessionalHomeDashboard as ProfessionalHome } from "@/features/professional/dashboard/screens/ProfessionalDashboard";

export function Patients({ compact = false }: { compact?: boolean }) {
  const [offset, setOffset] = useState(0);
  return (
    <PatientPage
      key={offset}
      compact={compact}
      offset={offset}
      setOffset={setOffset}
    />
  );
}
function PatientPage({
  compact,
  offset,
  setOffset,
}: {
  compact: boolean;
  offset: number;
  setOffset: (n: number) => void;
}) {
  const data = useResource<Patient[]>(
    `/psychologist/patients?limit=${compact ? 5 : 20}&offset=${offset}`,
  );
  const [query, setQuery] = useState("");
  const photos=useResource<string[]>("/psychologist/patients/photo-ids");
  const photoIds=new Set(photos.data??[]);
  if (data.error)
    return (
      <div className={withStyles(viewStyles, "stack")}>
        <Message error>{data.error}</Message>
        <Link className={withStyles(viewStyles, "text-link")} href="/app/conta">
          Conta e privacidade <ArrowRight size={14} aria-hidden="true" />
        </Link>
        <Button variant="outline" onClick={data.reload}>
          Tentar novamente
        </Button>
      </div>
    );
  return (
    <Resource {...data} loadingVariant="list">
      {!compact && (
        <div className={withStyles(viewStyles, "patient-list-toolbar")}>
          <label className={withStyles(viewStyles, "search patient-search")}>
            <span className={withStyles(viewStyles, "row")}>
              <Search size={15} aria-hidden="true" />
              Buscar nesta página
            </span>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por nome"
            />
          </label>
          <p className={withStyles(viewStyles, "hint patient-page-count")}>
            {data.data?.length ?? 0} {(data.data?.length ?? 0) === 1 ? "paciente nesta página" : "pacientes nesta página"}
          </p>
        </div>
      )}
      {!data.data?.length ? (
        <Empty
          title="Ainda não há pacientes vinculados"
          action={
            <Button asChild variant="outline">
              <Link href="/app/convites">
                <Plus />
                Enviar convite
              </Link>
            </Button>
          }
        >
          Envie um convite para criar o primeiro vínculo de acompanhamento.
        </Empty>
      ) : (
        <div className={withStyles(viewStyles, "patient-list")}>
          {!data.data.some((p) => p.displayName.toLocaleLowerCase("pt-BR").includes(query.toLocaleLowerCase("pt-BR"))) && <Empty title="Nenhum paciente encontrado nesta página" action={<Button variant="outline" onClick={() => setQuery("")}>Limpar busca</Button>}>Tente outro nome ou consulte as outras páginas.</Empty>}
          {data.data
            .filter((x) =>
              x.displayName
                .toLocaleLowerCase("pt-BR")
                .includes(query.toLocaleLowerCase("pt-BR")),
            )
            .map((p) => (
              <Link
                href={`/app/pacientes/${p.id}`}
                key={p.id}
                className={withStyles(viewStyles, `patient-row ${compact ? "is-compact" : ""}`)}
              >
                <PatientPhotoBadge id={p.id} name={p.displayName} available={photoIds.has(p.id)}/>
                <div className={withStyles(viewStyles, "patient-row-copy")}>
                  <strong>{p.displayName}</strong>
                  <small>{compact ? "Abrir acompanhamento" : "Vínculo ativo"}</small>
                </div>
                {!compact && <span className={withStyles(viewStyles, "patient-row-action")}>Ver acompanhamento</span>}
                <ArrowRight size={18} aria-hidden="true" />
              </Link>
            ))}
        </div>
      )}
      {!compact && (
        <Pager
          offset={offset}
          count={data.data?.length || 0}
          onChange={setOffset}
        />
      )}
    </Resource>
  );
}
export { Invitations } from "@/features/professional/invitations/screens/Invitations";
export { PatientDetail } from "@/features/professional/patients/screens/PatientDetail";
