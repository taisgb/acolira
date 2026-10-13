"use client";
import { useState } from "react";
import { ArrowLeft, BookOpen, Clock } from "lucide-react";
import type { ToolCatalogItem } from "@/lib/types";
import { Card, Empty, Header, Message, Resource, useResource } from "./common";
import { Button } from "./ui/button";
import { fieldLabel } from "@/lib/tool-runtime";
import { ToolAssignmentForm } from "./tools";

export function Library() {
  const data = useResource<ToolCatalogItem[]>("/therapeutic-tools");
  const [selected, setSelected] = useState<ToolCatalogItem | null>(null);
  const [assigning, setAssigning] = useState(false);
  const [assigned, setAssigned] = useState(false);
  const [query, setQuery] = useState("");
  const matches = data.data?.filter((t) => [t.definition.name, ...t.definition.approaches, ...t.definition.goals].join(" ").toLocaleLowerCase("pt-BR").includes(query.toLocaleLowerCase("pt-BR"))) || [];
  return (
    <>
      <Header
        eyebrow="RECURSOS PARA O ACOMPANHAMENTO"
        title="Biblioteca Terapêutica"
        description="Conheça e indique atividades disponíveis para apoiar o acompanhamento."
      />
      {assigned && <Message>Ferramenta indicada ao paciente.</Message>}
      <Resource {...data} loadingVariant="list">
        {selected ? (
          <div className="stack">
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
                <Button variant="ghost" className="library-back" onClick={() => setSelected(null)}>
                  <ArrowLeft size={16} aria-hidden="true" /> Voltar à biblioteca
                </Button>
                <div className="library-detail-header">
                  <div>
                    <div className="eyebrow">{selected.definition.code} · {selected.definition.approaches.join(" · ")}</div>
                    <h2>{selected.definition.name}</h2>
                  </div>
                  <Button onClick={() => setAssigning(true)}>Indicar a paciente</Button>
                </div>
                <p className="library-detail-description">{selected.definition.description}</p>
                <div className="library-meta">
                  <Clock size={16} />
                  {selected.definition.estimatedDuration}
                </div>
                {selected.definition.goals.length > 0 && <p className="hint library-goals">Objetivos: {selected.definition.goals.join(" · ")}</p>}
                <div className="divider" />
                <h3>Estrutura da atividade</h3>
                {selected.definition.rules.requiresGuidance && <Message>Orientação prévia necessária antes de indicar.</Message>}
                {selected.definition.rules.requiresContentReview && <Message>Revise esta adaptação e combine as condições de uso antes da indicação.</Message>}
                {selected.definition.rules.phases.map(phase => <section key={phase}>
                  <h3>{({ MAIN:"Atividade", PLAN:"Planejamento", REVIEW:"Revisão", CREATE:"Criação do cartão", USE:"Uso do cartão" } as Record<string,string>)[phase] || phase}</h3>
                  {selected.definition.steps.filter(step => !step.config.phase || step.config.phase === phase).map((step, i) => <article key={step.id} className="entry">
                    <h3>{i + 1}. {step.title}</h3><p>{step.description}</p>
                    {step.condition && <p className="hint">Apresentada quando: {step.condition.all.map((condition, j) => {
                      const sourceStep = selected.definition.steps.find(s => s.key === condition.key);
                      const field = condition.source === "answer" ? sourceStep?.config.answer : selected.definition.assignmentFields.find(f => f.key === condition.key)?.field;
                      const names = (Array.isArray(condition.value) ? condition.value : [condition.value]).map(value => field?.kind === "choice" ? field.options.find(o => o.id === value)?.label || String(value) : typeof value === "boolean" ? (value ? "sim" : "não") : fieldLabel(String(value ?? "")));
                      const name = condition.key === "sourceAvailable" ? "Registro de origem disponível" : condition.key === "sourceEmotionalRecordId" ? "Registro de origem" : condition.key === "phase" ? "Fase" : sourceStep?.title || fieldLabel(condition.key);
                      return <span key={j}>{j ? "; " : ""}{name}: {condition.op === "exists" ? "preenchido" : condition.op === "missing" ? "ausente" : names.join(" ou ")}</span>;
                    })}</p>}
                    {step.required && <small>Etapa obrigatória quando aplicável</small>}
                  </article>)}
                </section>)}
              </Card>
            )}
          </div>
        ) : (
          <>
            <label className="search library-search">
              Buscar ferramenta
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Nome, abordagem ou objetivo" />
            </label>
            <div className="library-grid">
              {matches.map((tool) => (
                  <Card className="library-card" key={tool.id}>
                    <BookOpen size={22} aria-hidden="true" />
                    <div className="eyebrow library-card-code">{tool.definition.code}</div>
                    <h3>{tool.definition.name}</h3>
                    <p>{tool.definition.description}</p>
                    <div className="row spread">
                      <span className="hint"><Clock size={13} className="inline" /> {tool.definition.estimatedDuration}</span>
                      <Button variant="outline" size="sm" onClick={() => { setAssigned(false); setSelected(tool); }}>
                        Ver e indicar
                      </Button>
                    </div>
                  </Card>
                ))}
            </div>
            {data.data?.length === 0 && (
              <Empty title="Biblioteca indisponível">Nenhuma ferramenta está disponível para esta conta.</Empty>
            )}
            {!!data.data?.length && matches.length === 0 && <Empty title="Nenhuma ferramenta encontrada" action={<Button variant="outline" onClick={() => setQuery("")}>Limpar busca</Button>}>Tente outro nome, abordagem ou objetivo.</Empty>}
          </>
        )}
      </Resource>
    </>
  );
}
