"use client";
import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./Library.module.css";
import { useState } from "react";
import { ArrowLeft, Clock, Search } from "lucide-react";
import { LIBRARY_OBJECTIVES, libraryObjectiveLabel, libraryPresentation, librarySearchText, toolMatchesObjective, type LibraryFilter } from "@/features/therapeutic-tools/model/library-presentation";
import type { ToolCatalogItem } from "@/lib/types";
import { Card } from "@/shared/ui/Card";
import { Empty } from "@/shared/ui/Empty";
import { Header } from "@/shared/ui/Header";
import { Message } from "@/shared/ui/Message";
import { Resource } from "@/shared/feedback/Resource";
import { useResource } from "@/shared/hooks/useResource";
import { Button } from "@/shared/ui/Button/Button";
import { humanStepCondition, stepInPhase, TOOL_PHASE_LABELS } from "@/features/therapeutic-tools/model/library-step-presentation";
import { ToolAssignmentForm } from "@/features/professional/tools/components/ToolAssignmentForm";

export function Library() {
  const data = useResource<ToolCatalogItem[]>("/therapeutic-tools");
  const [selected, setSelected] = useState<ToolCatalogItem | null>(null);
  const [assigning, setAssigning] = useState(false);
  const [assigned, setAssigned] = useState(false);
  const [query, setQuery] = useState("");
  const [objective, setObjective] = useState<LibraryFilter>("todas");
  const needle = librarySearchText(query);
  const matches = (data.data ?? []).filter((tool) => {
    const definition = tool.definition;
    if (!toolMatchesObjective(definition.code, objective)) return false;
    return !needle || librarySearchText([
      definition.name, definition.description, ...definition.approaches,
      ...definition.goals, ...definition.topics,
      libraryObjectiveLabel(libraryPresentation(definition.code).primary),
      ...libraryPresentation(definition.code).related.map(libraryObjectiveLabel),
    ].join(" ")).includes(needle);
  });
  return (
    <div className={withStyles(viewStyles, "library-page")}>
      <div className={withStyles(viewStyles, "library-page-hero")}>
        <Header
          eyebrow="RECURSOS PARA O ACOMPANHAMENTO"
          title="Biblioteca Terapêutica"
          description="Encontre ferramentas de acordo com o objetivo do acompanhamento."
        />
      </div>
      {assigned && <Message>Ferramenta indicada ao paciente.</Message>}
      <Resource {...data} loadingVariant="list">
        {selected ? (
          <div className={withStyles(viewStyles, "stack library-page")}>
            {assigning ? (
              <ToolAssignmentForm
                tool={selected}
                onDone={(saved) => {
                  setAssigning(false);
                  setAssigned(saved);
                }}
              />
            ) : (
              <Card>
                <Button variant="ghost" className={withStyles(viewStyles, "library-back")} onClick={() => setSelected(null)}>
                  <ArrowLeft size={16} aria-hidden="true" /> Voltar à biblioteca
                </Button>
                <div className={withStyles(viewStyles, "library-detail-header")}>
                  <div>
                    <div className={withStyles(viewStyles, "eyebrow")}>{selected.definition.approaches.join(" · ") || "Autorregulação"} · {libraryObjectiveLabel(libraryPresentation(selected.definition.code).primary)}</div>
                    <h2>{selected.definition.name}</h2>
                  </div>
                  <Button onClick={() => setAssigning(true)}>Indicar a paciente</Button>
                </div>
                <p className={withStyles(viewStyles, "library-detail-description")}>{selected.definition.description}</p>
                <div className={withStyles(viewStyles, "library-meta")}>
                  <Clock size={16} />
                  {selected.definition.estimatedDuration}
                </div>
                {selected.definition.goals.length > 0 && <p className={withStyles(viewStyles, "hint library-goals")}>Objetivos: {selected.definition.goals.join(" · ")}</p>}
                <div className={withStyles(viewStyles, "divider")} />
                <h3>Estrutura da atividade</h3>
                {selected.definition.rules.requiresGuidance && <Message>Orientação prévia necessária antes de indicar.</Message>}
                {selected.definition.rules.requiresContentReview && <Message>Revise esta adaptação e combine as condições de uso antes da indicação.</Message>}
                {selected.definition.rules.phases.map(phase => <section key={phase}>
                  <h3>{TOOL_PHASE_LABELS[phase] || "Etapa da atividade"}</h3>
                  {selected.definition.steps.filter(step => stepInPhase(step, phase, selected.definition.rules.phases)).map((step, i) => <article key={step.id} className={withStyles(viewStyles, "entry")}>
                    <h3>{i + 1}. {step.title}</h3><p>{step.description}</p>
                    {humanStepCondition(step, selected.definition) && <p className={withStyles(viewStyles, "hint")} aria-label="Condição de apresentação da etapa">{humanStepCondition(step, selected.definition)}</p>}
                    {step.required && <small>Etapa necessária quando apresentada</small>}
                  </article>)}
                </section>)}
              </Card>
            )}
          </div>
        ) : (
          <>
            <div className={withStyles(viewStyles, "library-page")}>
              <div className={withStyles(viewStyles, "library-toolbar")}>
                <label className={withStyles(viewStyles, "library-search-field")} htmlFor="library-tool-search">
                  <Search size={18} aria-hidden="true" />
                  <input id="library-tool-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar por nome, objetivo ou abordagem" />
                </label>
                <div className={withStyles(viewStyles, "library-objective-filters")} role="group" aria-label="Filtrar ferramentas por objetivo">
                  <button className={withStyles(viewStyles, objective === "todas" ? "is-selected" : "")} type="button" aria-pressed={objective === "todas"} onClick={() => setObjective("todas")}>Todas</button>
                  {LIBRARY_OBJECTIVES.map((item) => (
                    <button key={item.id} className={withStyles(viewStyles, objective === item.id ? "is-selected" : "")} type="button" aria-pressed={objective === item.id} onClick={() => setObjective(item.id)}>{item.label}</button>
                  ))}
                </div>
              </div>
              <p className={withStyles(viewStyles, "library-result-count")} role="status">{matches.length} {matches.length === 1 ? "ferramenta encontrada" : "ferramentas encontradas"}</p>
              <div className={withStyles(viewStyles, "library-grid")}>
                {matches.map((tool) => {
                  const presentation = libraryPresentation(tool.definition.code);
                  const Icon = presentation.icon;
                  return <Card className={withStyles(viewStyles, "library-card library-objective-card")} key={tool.id}>
                    <div className={withStyles(viewStyles, "library-card-heading")}>
                      <span className={withStyles(viewStyles, "library-card-icon")} aria-hidden="true"><Icon size={25} /></span>
                      <span className={withStyles(viewStyles, "library-card-objective")}>{libraryObjectiveLabel(presentation.primary)}</span>
                    </div>
                    <h3>{tool.definition.name}</h3>
                    <p>{tool.definition.description}</p>
                    <div className={withStyles(viewStyles, "row spread")}>
                      <span className={withStyles(viewStyles, "hint")}><Clock size={13} className={withStyles(viewStyles, "inline")} aria-hidden="true" /> {tool.definition.estimatedDuration}</span>
                      <Button variant="outline" size="sm" onClick={() => { setAssigned(false); setSelected(tool); }}>Ver e indicar</Button>
                    </div>
                  </Card>;
                })}
              </div>
            </div>
            {data.data?.length === 0 && (
              <Empty title="Biblioteca indisponível">Nenhuma ferramenta está disponível para esta conta.</Empty>
            )}
            {!!data.data?.length && matches.length === 0 && <Empty title="Nenhuma ferramenta encontrada" action={<Button variant="outline" onClick={() => { setQuery(""); setObjective("todas"); }}>Limpar filtros</Button>}>Altere a busca ou selecione outro objetivo.</Empty>}
          </>
        )}
      </Resource>
    </div>
  );
}
