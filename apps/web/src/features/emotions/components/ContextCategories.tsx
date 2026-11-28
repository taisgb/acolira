"use client";
import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./ContextCategories.module.css";
import { useState } from "react";
import {
  BookOpen, BriefcaseBusiness, Heart, HeartPulse, LayoutGrid,
  Moon, MoreHorizontal, Star, UsersRound,
  type LucideIcon,
} from "lucide-react";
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
const contextIcons: Record<string, LucideIcon> = {
  WORK: BriefcaseBusiness,
  RELATIONSHIPS: Heart,
  FAMILY: UsersRound,
  HEALTH: HeartPulse,
  SLEEP: Moon,
  STUDY: BookOpen,
  LEISURE: Star,
  OTHER: MoreHorizontal,
};

export function ContextCategories({
  tags,
  onTags,
  appearance = "default",
}: {
  tags: string[];
  onTags: (v: string[]) => void;
  appearance?: "default" | "record";
}) {
  return (
    <fieldset className={withStyles(viewStyles, `context-categories ${appearance === "record" ? "context-categories--record" : ""}`)}>
      <legend>
        {appearance === "record" && <span className={withStyles(viewStyles, "context-categories-heading-icon")} aria-hidden="true"><LayoutGrid size={19} /></span>}
        Quais áreas fizeram parte deste momento?
      </legend>
      <p className={withStyles(viewStyles, "hint")}>Selecione de 1 a 4 categorias. Essas informações serão compartilhadas com quem acompanha você.</p>
      <div className={withStyles(viewStyles, "context-category-options")}>
        {Object.entries(contextLabels).map(([code, label]) => {
          const Icon = contextIcons[code];
          return (
            <label key={code} className={withStyles(viewStyles, `context-category-chip ${tags.includes(code) ? "is-selected" : ""}`)}>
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
              {appearance === "record" && <span className={withStyles(viewStyles, `context-category-icon context-category-icon--${code.toLowerCase()}`)} aria-hidden="true"><Icon size={17} strokeWidth={1.9} /></span>}
              <span>{label}</span>
            </label>
          );
        })}
      </div>
      {appearance === "record" && (
        <p className={withStyles(viewStyles, "context-category-selection-note")} role="status">
          {tags.length === 0
            ? "Escolha pelo menos uma área para continuar."
            : `${tags.length} de 4 áreas selecionadas.`}
        </p>
      )}
    </fieldset>
  );
}
export function RecordContextCategories({
  tags = [],
}: {
  tags?: string[];
}) {
  const [value, setValue] = useState(tags);
  return (
    <ContextCategories
      tags={value}
      onTags={setValue}
    />
  );
}
