"use client";
import { useState } from "react";
export const contextLabels: Record<string, string> = {
  WORK: "Trabalho",
  RELATIONSHIPS: "Relacionamentos",
  FAMILY: "Família",
  HEALTH: "Saúde",
  SLEEP: "Sono",
  STUDY: "Estudos",
  LEISURE: "Lazer",
  OTHER: "Outro",
};
export function ContextCategories({
  tags,
  allowed,
  onTags,
  onAllowed,
}: {
  tags: string[];
  allowed: boolean;
  onTags: (v: string[]) => void;
  onAllowed: (v: boolean) => void;
}) {
  return (
    <fieldset className="context-categories">
      <legend>Quais áreas fizeram parte deste momento?</legend>
      <p className="hint">Opcional · escolha até 4 categorias.</p>
      <div className="context-category-options">
        {Object.entries(contextLabels).map(([code, label]) => (
          <label key={code} className={`context-category-chip ${tags.includes(code) ? "is-selected" : ""}`}>
            <input
              name="contextTags"
              type="checkbox"
              value={code}
              checked={tags.includes(code)}
              disabled={!tags.includes(code) && tags.length >= 4}
              onChange={(e) =>
                onTags(
                  e.target.checked
                    ? [...tags, code]
                    : tags.filter((t) => t !== code),
                )
              }
            />
            {label}
          </label>
        ))}
      </div>
      <label className="context-consent">
        <input
          type="checkbox"
          name="contextAnalysisAllowed"
          checked={allowed}
          onChange={(e) => onAllowed(e.target.checked)}
        />
        <span>Compartilhar categorias com meu profissional
          <small>Autorizo o uso destas categorias nas análises do meu acompanhamento.</small>
        </span>
      </label>
      <p className="hint">
        Opcional. Você pode desmarcar esta autorização ao editar o registro. Os
        comentários livres não entram nas análises.
      </p>
    </fieldset>
  );
}
export function RecordContextCategories({
  tags = [],
  allowed = false,
}: {
  tags?: string[];
  allowed?: boolean;
}) {
  const [value, setValue] = useState(tags),
    [shared, setShared] = useState(allowed);
  return (
    <ContextCategories
      tags={value}
      allowed={shared}
      onTags={setValue}
      onAllowed={setShared}
    />
  );
}
