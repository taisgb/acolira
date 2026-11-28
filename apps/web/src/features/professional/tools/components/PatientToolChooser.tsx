"use client";

import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./PatientToolChooser.module.css";
import { useState } from "react";
import { ArrowLeft, ArrowRight, Clock3, Search } from "lucide-react";
import {
  LIBRARY_OBJECTIVES,
  libraryObjectiveLabel,
  libraryPresentation,
  librarySearchText,
  toolMatchesObjective,
  type LibraryFilter,
} from "@/features/therapeutic-tools/model/library-presentation";
import type { ToolCatalogItem } from "@/lib/types";
import { Empty } from "@/shared/ui/Empty";
import { Resource } from "@/shared/feedback/Resource";
import { useResource } from "@/shared/hooks/useResource";
import { Button } from "@/shared/ui/Button/Button";

type Props = {
  onChoose: (tool: ToolCatalogItem) => void;
  onCancel: () => void;
};

/** Catálogo de seleção usado apenas dentro da ficha de um paciente vinculado. */
export function PatientToolChooser({ onChoose, onCancel }: Props) {
  const tools = useResource<ToolCatalogItem[]>("/therapeutic-tools");
  const [query, setQuery] = useState("");
  const [objective, setObjective] = useState<LibraryFilter>("todas");
  const needle = librarySearchText(query);
  const matches = (tools.data ?? []).filter(({ definition }) => {
    if (!toolMatchesObjective(definition.code, objective)) return false;
    if (!needle) return true;
    const presentation = libraryPresentation(definition.code);
    return librarySearchText([
      definition.name,
      definition.description,
      ...definition.goals,
      ...definition.approaches,
      ...definition.topics,
      libraryObjectiveLabel(presentation.primary),
      ...presentation.related.map(libraryObjectiveLabel),
    ].join(" ")).includes(needle);
  });

  return (
    <section className={withStyles(viewStyles, "patient-tool-chooser")} aria-labelledby="patient-tool-chooser-title">
      <div className={withStyles(viewStyles, "patient-tool-chooser-heading")}>
        <div>
          <span className={withStyles(viewStyles, "eyebrow")}>INDICAÇÃO DE ATIVIDADE</span>
          <h2 id="patient-tool-chooser-title">Escolher ferramenta</h2>
          <p>Selecione a ferramenta que deseja indicar ao paciente deste acompanhamento.</p>
        </div>
        <Button type="button" variant="outline" onClick={onCancel}>
          <ArrowLeft size={16} aria-hidden="true" /> Voltar às atividades
        </Button>
      </div>
      <div className={withStyles(viewStyles, "patient-tool-chooser-toolbar")}>
        <label className={withStyles(viewStyles, "patient-tool-chooser-search")}>
          <Search size={18} aria-hidden="true" />
          <span className={withStyles(viewStyles, "sr-only")}>Buscar ferramenta</span>
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar por nome, objetivo ou abordagem" />
        </label>
        <div className={withStyles(viewStyles, "patient-tool-chooser-filters")} role="group" aria-label="Filtrar ferramentas por objetivo">
          <button type="button" className={withStyles(viewStyles, objective === "todas" ? "is-selected" : "")} aria-pressed={objective === "todas"} onClick={() => setObjective("todas")}>Todas</button>
          {LIBRARY_OBJECTIVES.map(({ id, label }) => (
            <button key={id} type="button" className={withStyles(viewStyles, objective === id ? "is-selected" : "")} aria-pressed={objective === id} onClick={() => setObjective(id)}>{label}</button>
          ))}
        </div>
      </div>
      <Resource {...tools} loadingVariant="list">
        <p className={withStyles(viewStyles, "patient-tool-chooser-count")} role="status">{matches.length} {matches.length === 1 ? "ferramenta encontrada" : "ferramentas encontradas"}</p>
        {matches.length ? (
          <div className={withStyles(viewStyles, "patient-tool-chooser-grid")}>
            {matches.map((tool) => {
              const presentation = libraryPresentation(tool.definition.code);
              const Icon = presentation.icon;
              return (
                <article className={withStyles(viewStyles, "patient-tool-choice")} key={tool.id}>
                  <div className={withStyles(viewStyles, "patient-tool-choice-heading")}>
                    <span className={withStyles(viewStyles, "patient-tool-choice-icon")} aria-hidden="true"><Icon size={22}/></span>
                    <span className={withStyles(viewStyles, "patient-tool-choice-objective")}>{libraryObjectiveLabel(presentation.primary)}</span>
                  </div>
                  <h3>{tool.definition.name}</h3>
                  <p>{tool.definition.description}</p>
                  <div className={withStyles(viewStyles, "patient-tool-choice-footer")}>
                    <span><Clock3 size={14} aria-hidden="true"/> {tool.definition.estimatedDuration}</span>
                    <Button type="button" variant="outline" size="sm" onClick={() => onChoose(tool)}>
                      Selecionar <ArrowRight size={15} aria-hidden="true"/>
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <Empty title="Nenhuma ferramenta encontrada">
            Altere a busca ou escolha outro objetivo.
          </Empty>
        )}
      </Resource>
    </section>
  );
}
