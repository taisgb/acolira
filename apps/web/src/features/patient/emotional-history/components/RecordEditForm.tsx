"use client";

import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./RecordEditForm.module.css";
import { useState, type FormEvent } from "react";
import type { Emotion, RecordItem } from "@/lib/types";
import { emotionColors } from "@/features/emotions/model/emotion-colors";
import { EmotionGlyph } from "@/features/emotions/components/EmotionGlyph";
import { RecordContextCategories } from "@/features/emotions/components/ContextCategories";
import { Button } from "@/shared/ui/Button/Button";
import { intensityLabels } from "@/features/patient/emotional-records/model/intensityLabels";

export function RecordEditForm({ record, emotions, saving, onCancel, onSubmit }: { record: RecordItem; emotions: Emotion[]; saving: boolean; onCancel: () => void; onSubmit: (e: FormEvent<HTMLFormElement>) => void }) {
  const [emotionId, setEmotionId] = useState(record.emotionId);
  const [variantId, setVariantId] = useState(record.emotionVariantId || "");
  const [editIntensity, setEditIntensity] = useState(record.intensity);
  const selectedEmotion = emotions.find((emotion) => emotion.id === emotionId);
  const variants = selectedEmotion?.variants.filter(v => (selectedEmotion.isActive !== false && v.isActive !== false) || (emotionId === record.emotionId && v.id === record.emotionVariantId)) || [];
  return (
    <form className={withStyles(viewStyles, "stack record-edit-form")} onSubmit={onSubmit}>
      <div className={withStyles(viewStyles, "record-edit-group")}>
        <span className={withStyles(viewStyles, "field-label")}>Emoção</span>
        <input type="hidden" name="emotionId" value={emotionId} />
        <div className={withStyles(viewStyles, "record-edit-emotions")} role="group" aria-label="Escolha a emoção">
          {emotions.filter(e => e.isActive !== false || e.id === record.emotionId).map((emotion) => (
            <button
              key={emotion.id}
              type="button"
              className={withStyles(viewStyles, "record-edit-emotion")}
              style={{ backgroundColor: emotionId === emotion.id ? emotionColors(emotion.code).background : undefined, borderColor: emotionId === emotion.id ? "var(--primary)" : undefined }}
              aria-pressed={emotionId === emotion.id}
              onClick={() => {
                setEmotionId(emotion.id);
                setVariantId(emotion.id === record.emotionId ? (record.emotionVariantId || "") : "");
              }}
            >
              <EmotionGlyph code={emotion.code} />
              <span>{emotion.name}</span>
            </button>
          ))}
        </div>
      </div>

      {!!variants.length && (
        <div className={withStyles(viewStyles, "record-edit-group")}>
          <span className={withStyles(viewStyles, "field-label")}>Detalhar emoção</span>
          <input type="hidden" name="emotionVariantId" value={variantId} />
          <div className={withStyles(viewStyles, "emotion-variant-grid")} role="group" aria-label={`Variações de ${selectedEmotion?.name || "emoção"}`}>
            {variants.map((item) => (
              <button
                key={item.id}
                type="button"
                className={withStyles(viewStyles, "emotion-variant-choice")}
                aria-pressed={variantId === item.id}
                onClick={() => setVariantId(item.id)}
              >
                {item.name}
              </button>
            ))}
          </div>
        </div>
      )}
      {!variants.length && <input type="hidden" name="emotionVariantId" value="" />}

      <div className={withStyles(viewStyles, "record-edit-group")}>
        <span className={withStyles(viewStyles, "field-label")}>Intensidade</span>
        <input type="hidden" name="intensity" value={editIntensity} />
        <div className={withStyles(viewStyles, "intensity record-edit-intensity")} aria-label="Escolha a intensidade">
          {[1,2,3,4,5].map((n) => (
            <button key={n} type="button" aria-pressed={editIntensity === n} onClick={() => setEditIntensity(n)}>
              {n}
            </button>
          ))}
        </div>
        <small className={withStyles(viewStyles, "hint")}>{intensityLabels[editIntensity]} · {editIntensity}/5</small>
      </div>

      <label>Contexto opcional<textarea name="context" defaultValue={record.context || ""} maxLength={4000} /></label>
      <RecordContextCategories tags={record.contextTags}/>
      <div className={withStyles(viewStyles, "row record-edit-actions")}><Button disabled={saving}>Salvar alterações</Button><Button type="button" variant="ghost" onClick={onCancel}>Cancelar</Button></div>
    </form>
  );
}
