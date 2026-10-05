"use client";
import { useState } from "react";
import { BookOpen, Clock } from "lucide-react";
import type { ToolCatalogItem } from "@/lib/types";
import { Card, Empty, Header, Message, Resource, useResource } from "./common";
import { Button } from "./ui/button";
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
      <Resource {...data}>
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
                <Button variant="ghost" onClick={() => setSelected(null)}>
                  ← Voltar à biblioteca
                </Button>
                <div className="row spread" style={{ marginTop: 20 }}>
                  <div>
                    <div className="eyebrow">{selected.definition.code} · {selected.definition.approaches.join(" · ")}</div>
                    <h2>{selected.definition.name}</h2>
                  </div>
                  <Button onClick={() => setAssigning(true)}>Indicar a paciente</Button>
                </div>
                <p style={{ marginTop: 12 }}>{selected.definition.description}</p>
                <div className="row" style={{ marginTop: 18 }}>
                  <Clock size={16} />
                  {selected.definition.estimatedDuration}
                </div>
                {selected.definition.goals.length > 0 && <p className="hint" style={{ marginTop: 12 }}>Objetivos: {selected.definition.goals.join(" · ")}</p>}
                <div className="divider" />
                <h3>Estrutura da atividade</h3>
                {selected.definition.steps.map((step, i) => (
                  <article key={step.id} className="entry">
                    <h3>{i + 1}. {step.title}</h3>
                    <p>{step.description}</p>
                    {step.required && <small>Etapa obrigatória quando aplicável</small>}
                  </article>
                ))}
              </Card>
            )}
          </div>
        ) : (
          <>
            <label className="search" style={{ marginBottom: 22 }}>
              Buscar ferramenta
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Nome, abordagem ou objetivo" />
            </label>
            <div className="grid-equal">
              {matches.map((tool) => (
                  <Card className="library-card" key={tool.id}>
                    <BookOpen size={22} color="#8a9e76" />
                    <div className="eyebrow" style={{ marginTop: 12 }}>{tool.definition.code}</div>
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
