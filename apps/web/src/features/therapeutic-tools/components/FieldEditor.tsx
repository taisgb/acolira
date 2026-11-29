"use client";
import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./FieldEditor.module.css";
import { CheckCircle2 } from "lucide-react";
import type { Emotion, ToolField } from "@/lib/types";
import { fieldLabel, referenceOptions, toggleSelection } from "@/features/therapeutic-tools/model/tool-runtime";
import { Button } from "@/shared/ui/Button/Button";
import { Message } from "@/shared/ui/Message";
import { localDateTime } from "@/features/therapeutic-tools/lib/localDateTime";

type ToolPillOption = { id: string | number; label: string };

/** A seleção é visual, mas preserva os valores originais enviados à API. */
function ToolPillOptions({
  options,
  selected,
  onSelect,
  disabled = false,
  multiple = false,
}: {
  options: readonly ToolPillOption[];
  selected: readonly (string | number)[];
  onSelect: (id: string | number) => void;
  disabled?: boolean;
  multiple?: boolean;
}) {
  if (!options.length) return <p className={withStyles(viewStyles, "hint")} role="status">Nenhuma opção disponível nesta etapa.</p>;
  return (
    <div className={withStyles(viewStyles, "tool-field-pills")} role="group" aria-label={multiple ? "Selecione uma ou mais opções" : "Selecione uma opção"}>
      {options.map((option) => {
        const active = selected.includes(option.id);
        return (
          <button
            key={String(option.id)}
            type="button"
            className={withStyles(viewStyles, `tool-field-pill${active ? " is-selected" : ""}`)}
            aria-pressed={active}
            disabled={disabled}
            onClick={() => onSelect(option.id)}
          >
            {active && <CheckCircle2 size={17} strokeWidth={2} aria-hidden="true" />}
            <span>{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function FieldEditor({
  field,
  value,
  onChange,
  emotions,
  context = {},
  disabled = false,
  ariaLabel,
}: {
  field: ToolField;
  value: unknown;
  onChange: (value: unknown) => void;
  emotions?: Emotion[];
  context?: Record<string, unknown>;
  disabled?: boolean;
  /** Nome acessível do controle; a legenda do fieldset nomeia apenas o grupo. */
  ariaLabel?: string;
}) {
  if (field.kind === "text")
    return field.max > 220 ? (
      <textarea aria-label={ariaLabel} disabled={disabled} value={typeof value === "string" ? value : ""} maxLength={field.max} onChange={(e) => onChange(e.target.value)} />
    ) : (
      <input aria-label={ariaLabel} disabled={disabled} value={typeof value === "string" ? value : ""} maxLength={field.max} onChange={(e) => onChange(e.target.value)} />
    );
  if (field.kind === "number") {
    // Escalas curtas e discretas são escolhas, não um campo de digitação.
    const smallScale = field.integer && Number.isInteger(field.min) && Number.isInteger(field.max) && field.max >= field.min && field.max - field.min <= 10;
    if (smallScale) {
      const options = Array.from({ length: field.max - field.min + 1 }, (_, index) => ({ id: field.min + index, label: String(field.min + index) }));
      return <ToolPillOptions options={options} selected={typeof value === "number" ? [value] : []} disabled={disabled} onSelect={(id) => onChange(value === id ? undefined : Number(id))} />;
    }
    return <input aria-label={ariaLabel} disabled={disabled} type="number" min={field.min} max={field.max} step={field.integer ? 1 : "any"} value={typeof value === "number" ? value : ""} onChange={(e) => onChange(e.target.value === "" ? undefined : Number(e.target.value))} />;
  }
  if (field.kind === "boolean")
    return <ToolPillOptions
      options={[{ id: "true", label: "Sim" }, { id: "false", label: "Não" }]}
      selected={typeof value === "boolean" ? [String(value)] : []}
      disabled={disabled}
      onSelect={(id) => onChange(value === (id === "true") ? undefined : id === "true")}
    />;
  if (field.kind === "choice")
    return <ToolPillOptions
      options={field.options}
      selected={typeof value === "string" ? [value] : []}
      disabled={disabled}
      onSelect={(id) => onChange(value === id ? undefined : String(id))}
    />;
  if (field.kind === "emotion")
    return <ToolPillOptions
      options={(emotions ?? []).map((emotion) => ({ id: emotion.id, label: emotion.name }))}
      selected={typeof value === "string" ? [value] : []}
      disabled={disabled}
      onSelect={(id) => onChange(value === id ? undefined : String(id))}
    />;
  if (field.kind === "date_time") {
    const v = typeof value === "string" ? localDateTime(value) : "";
    return <input aria-label={ariaLabel} disabled={disabled} type="datetime-local" value={v} onChange={(e) => onChange(e.target.value ? new Date(e.target.value).toISOString() : undefined)} />;
  }
  if (field.kind === "reference") {
    const options = referenceOptions(context[field.key]);
    return <ToolPillOptions
      options={options}
      selected={typeof value === "string" ? [value] : []}
      disabled={disabled}
      onSelect={(id) => onChange(value === id ? undefined : String(id))}
    />;
  }
  if (field.kind === "list" && field.item.kind === "reference") {
    const options = referenceOptions(context[field.item.key]);
    const current = Array.isArray(value) ? value.map(String) : [];
    return <ToolPillOptions
      options={options}
      selected={current}
      multiple
      disabled={disabled}
      onSelect={(id) => onChange(toggleSelection(current, String(id), field))}
    />;
  }
  if (field.kind === "list" && field.item.kind === "choice") {
    const current = Array.isArray(value) ? value.map(String) : [];
    return <ToolPillOptions
      options={field.item.options}
      selected={current}
      multiple
      disabled={disabled}
      onSelect={(id) => {
        const optionId = String(id);
        if (current.includes(optionId)) { onChange(current.filter((item) => item !== optionId)); return; }
        if (field.exclusive?.includes(optionId)) { onChange([optionId]); return; }
        const withoutExclusive = current.filter((item) => !field.exclusive?.includes(item));
        onChange([...withoutExclusive, optionId].slice(0, field.max));
      }}
    />;
  }
  if (field.kind === "list" && field.item.kind === "object") {
    const itemFields = field.item.fields;
    const current = Array.isArray(value) ? value as Record<string, unknown>[] : [];
    return (
      <div className={withStyles(viewStyles, "stack nested-field")}>
        {current.map((item, index) => (
          <div className={withStyles(viewStyles, "entry")} key={String(item.id || index)}>
            <FieldEditor field={field.item} value={item} emotions={emotions} context={context} disabled={disabled} onChange={(next) => onChange(current.map((row, i) => i === index ? next as Record<string, unknown> : row))} />
            {!disabled && <Button type="button" variant="ghost" size="sm" onClick={() => onChange(current.filter((_, i) => i !== index))}>Remover item</Button>}
          </div>
        ))}
        {!disabled && current.length < field.max && <Button type="button" variant="outline" size="sm" onClick={() => {
          const next: Record<string, unknown> = {};
          if (itemFields.some((f) => f.key === "id")) next.id = crypto.randomUUID();
          onChange([...current, next]);
        }}>Adicionar item</Button>}
      </div>
    );
  }
  if (field.kind === "object") {
    const current = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
    return (
      <div className={withStyles(viewStyles, "stack nested-field")}>
        {field.fields.filter((f) => f.key !== "id").map((f) => (
          <fieldset className={withStyles(viewStyles, "tool-field-nested-group")} key={f.key}>
            <legend>
              {(f.key === "partA" || f.key === "partB") ? String(context[f.key] || fieldLabel(f.key)) : fieldLabel(f.key)} {f.required && <span aria-hidden="true">*</span>}
            </legend>
            <FieldEditor
              field={f.field}
              value={current[f.key]}
              emotions={f.key === "secondary" ? emotions?.filter(e => e.id !== current.primary) : emotions}
              context={context}
              disabled={disabled}
              ariaLabel={(f.key === "partA" || f.key === "partB") ? String(context[f.key] || fieldLabel(f.key)) : fieldLabel(f.key)}
              onChange={(next) => { const result = { ...current, [f.key]: next }; if (f.key === "primary" && Array.isArray(result.secondary)) result.secondary = result.secondary.filter(v => v !== next); if (next === undefined || (!f.required && next === "")) delete result[f.key]; onChange(result); }}
            />
          </fieldset>
        ))}
      </div>
    );
  }
  if (field.kind === "list") {
    const current = Array.isArray(value) ? value : [];
    return <div className={withStyles(viewStyles, "stack nested-field")}>
      {current.length === 0 && <p className={withStyles(viewStyles, "hint")}>Nenhum item adicionado.</p>}
      {current.map((item, index) => <fieldset className={withStyles(viewStyles, "entry")} key={index}>
        <legend>Item {index + 1}</legend>
        <FieldEditor field={field.item} value={item} onChange={(next) => onChange(current.map((old, i) => i === index ? next : old))} emotions={emotions} context={context} disabled={disabled} />
        {!disabled && <Button type="button" variant="ghost" onClick={() => onChange(current.filter((_, i) => i !== index))}>Remover item {index + 1}</Button>}
      </fieldset>)}
      {!disabled && current.length < field.max && <Button type="button" variant="outline" aria-label="Adicionar item" onClick={() => onChange([...current, null])}>Adicionar item</Button>}
    </div>;
  }
  return <Message error>Este campo não pôde ser apresentado. Atualize a página ou procure o suporte.</Message>;
}
