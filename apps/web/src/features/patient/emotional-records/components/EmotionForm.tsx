"use client";

import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./EmotionForm.module.css";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowRight, Pencil } from "lucide-react";
import { v7 as uuid } from "uuid";
import { EmotionFace } from "@/features/emotions/components/EmotionFace";
import { EmotionExplanation } from "@/features/emotions/components/EmotionExplanation";
import { EmotionGlyph } from "@/features/emotions/components/EmotionGlyph";
import { ContextCategories, contextLabels } from "@/features/emotions/components/ContextCategories";
import { emotionColors } from "@/features/emotions/model/emotion-colors";
import { api, ApiError } from "@/lib/api";
import type { PsychoeducationResult } from "@/features/emotions/model/psychoeducation";
import type { Emotion } from "@/lib/types";
import { Button } from "@/shared/ui/Button/Button";
import { ErrorText } from "@/shared/lib/error-text";
import { Message } from "@/shared/ui/Message";
import { Resource } from "@/shared/feedback/Resource";
import { useResource } from "@/shared/hooks/useResource";
import { getDeviceTimeZone } from "@/lib/time-zone";
import { newRecordBody } from "@/features/patient/emotional-records/model/record-body";
import { intensityLabels } from "@/features/patient/emotional-records/model/intensityLabels";

export function EmotionForm({ onSaved }: { onSaved: () => void }) {
  const emotions = useResource<Emotion[]>("/emotions");
  const [explanations, setExplanations] = useState<PsychoeducationResult | null>(null);
  useEffect(() => {
    let active = true;
    void api<PsychoeducationResult>("/emotions/psychoeducation")
      .then(result => { if (active && result.enabled) setExplanations(result); })
      .catch(() => { /* Optional content must never block emotional registration. */ });
    return () => { active = false; };
  }, []);

  const [selected, setSelected] = useState("");
  const [variant, setVariant] = useState("");
  const [intensity, setIntensity] = useState(3);
  const [context, setContext] = useState("");
  const [contextTags,setContextTags]=useState<string[]>([]);
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(false);
  const attempt = useRef<{ body: unknown } | null>(null);
  const lock = useRef(false);
  const emotion = emotions.data?.find((item) => item.id === selected);
  const variantName = emotion?.variants.find((item) => item.id === variant)?.name;
  const mainExplanation = explanations?.entries.find(entry => entry.kind === "MAIN_EMOTION" && entry.emotionId === selected);
  const variantExplanation = explanations?.entries.find(entry => entry.kind === "VARIANT" && entry.emotionId === selected && entry.variantId === variant);

  const needsDetail = !!emotion?.variants.length;
  const steps = ["Emoção", ...(emotion?.variants.length === 0 ? [] : ["Detalhar emoção"]), "Intensidade", "Contexto", "Confirmar"];
  const current = steps[step] ?? "Confirmar";

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if ((current === "Detalhar emoção" || current === "Confirmar") && needsDetail && !variantName) {
      setError("Escolha uma subemoção para continuar.");
      return;
    }
    if (current !== "Confirmar") {
      if (current === "Contexto" && contextTags.length < 1) {
        setError("Selecione pelo menos uma categoria para continuar.");
        return;
      }
      setError("");
      if (selected) setStep((value) => value + 1);
      return;
    }
    if (!selected || lock.current) return;
    if (contextTags.length < 1 || contextTags.length > 4) { setError("Selecione de 1 a 4 categorias."); return; }
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      attempt.current ??= {
        body: newRecordBody({
          emotionId: selected,
          emotionVariantId: variant || null,
          intensity,
          context: context.trim() || null, contextTags,
        }, { newId: uuid, now: () => new Date(), deviceTimeZone: getDeviceTimeZone }),
      };
      setPending(true);
      await api("/emotional-records", "POST", attempt.current.body);
      attempt.current = null;
      setPending(false);
      onSaved();
    } catch (cause) {
      if (cause instanceof ApiError && [400, 403, 422].includes(cause.status)) {
        attempt.current = null;
        setPending(false);
      }
      setError(ErrorText(cause));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <Resource {...emotions} loadingVariant="form">
      <form onSubmit={submit} className={withStyles(viewStyles, "stack emotion-flow")}>
        <div className={withStyles(viewStyles, "emotion-flow-progress")} role="status" aria-live="polite">
          <span>Etapa {step + 1} de {steps.length}</span>
          <strong>{current}</strong>
        </div>
        <progress className={withStyles(viewStyles, "emotion-progress")} aria-label="Progresso do registro" value={step + 1} max={steps.length} />

        <fieldset disabled={busy || pending} className={withStyles(viewStyles, "emotion-flow-step")}>
          <legend className={withStyles(viewStyles, "sr-only")}>{current}</legend>

          {current === "Emoção" && (
            <>
              <div className={withStyles(viewStyles, "patient-step-heading")}>
                <h2>Qual emoção está mais presente agora?</h2>
                <p className={withStyles(viewStyles, "hint")}>Escolha a que mais se aproxima do que você percebe neste momento.</p>
              </div>
              <div className={withStyles(viewStyles, "emotion-grid")}>
                {emotions.data?.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={withStyles(viewStyles, "emotion-choice")}
                    aria-label={item.name}
                    style={selected === item.id ? { borderColor: "var(--primary)" } : undefined}
                    aria-pressed={selected === item.id}
                    onClick={() => {
                      setSelected(item.id);
                      setVariant("");
                    }}
                  >
                    <span className={withStyles(viewStyles, "emotion-choice-icon")} style={{ backgroundColor: emotionColors(item.code).background, color: emotionColors(item.code).foreground }}><EmotionFace code={item.code} selected={selected === item.id} /></span>
                    <span>{item.name}</span>
                  </button>
                ))}
              </div>
              <EmotionExplanation key={selected} definition={mainExplanation} faceCode={emotion?.code} />
            </>
          )}

          {current === "Detalhar emoção" && emotion && (
            <div className={withStyles(viewStyles, "emotion-variant-panel")}>
              <div className={withStyles(viewStyles, "patient-step-heading")}>
                <div className={withStyles(viewStyles, "emotion-review-row")}>
                  <span>Emoção escolhida</span>
                  <strong style={{ color: emotionColors(emotion.code).foreground }}><EmotionGlyph code={emotion.code} /> {emotion.name}</strong>
                </div>
                <h2>Qual palavra descreve melhor essa emoção?</h2>
                <p className={withStyles(viewStyles, "hint")}>Escolha uma subemoção para continuar.</p>
              </div>
              <div className={withStyles(viewStyles, "emotion-variant-grid")} role="group" aria-label={`Variações de ${emotion.name}`}>
                {emotion.variants.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={withStyles(viewStyles, "emotion-variant-choice")}
                    aria-pressed={variant === item.id}
                    onClick={() => { setVariant(item.id); setError(""); }}
                  >
                    {item.name}
                  </button>
                ))}
              </div>
              <EmotionExplanation key={variant} definition={variantExplanation} faceCode={emotion.code} />
            </div>
          )}

          {current === "Intensidade" && (
            <>
              <div className={withStyles(viewStyles, "patient-step-heading")}>
                <h2>Com que intensidade você sente isso?</h2>
                <p className={withStyles(viewStyles, "hint")}>Não existe resposta certa. Marque a intensidade percebida agora.</p>
              </div>
              <div className={withStyles(viewStyles, "intensity")} aria-label="Escolha a intensidade">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-label={`Intensidade ${n} de 5`}
                    aria-pressed={intensity === n}
                    onClick={() => setIntensity(n)}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <div className={withStyles(viewStyles, "intensity-selected")} aria-live="polite">
                <strong>{intensityLabels[intensity]}</strong>
                <span>{intensity}/5</span>
              </div>
              <div className={withStyles(viewStyles, "intensity-labels")}><span>Menos intensa</span><span>Mais intensa</span></div>
            </>
          )}

          {current === "Contexto" && (
            <div className={withStyles(viewStyles, "patient-step-field patient-step-field--context")}>
              <div className={withStyles(viewStyles, "patient-step-heading")}>
                <h2>Quer registrar o que estava acontecendo?</h2>
                <p className={withStyles(viewStyles, "hint")} id="patient-context-description">O texto é opcional. Se preenchido, será compartilhado com quem acompanha você.</p>
              </div>
              <div className={withStyles(viewStyles, "patient-context-input-wrap")}>
                <Pencil size={17} className={withStyles(viewStyles, "patient-context-input-icon")} aria-hidden="true" />
                <label className={withStyles(viewStyles, "sr-only")} htmlFor="patient-context-description-input">O que estava acontecendo? (opcional)</label>
                <textarea
                  id="patient-context-description-input"
                  aria-describedby="patient-context-description patient-context-counter"
                  name="context"
                  value={context}
                  onChange={(e) => setContext(e.target.value)}
                  maxLength={4000}
                  placeholder="O que estava acontecendo?"
                />
              </div>
              <p id="patient-context-counter" className={withStyles(viewStyles, "patient-context-character-counter")}>{context.length}/4000 caracteres</p>
              <ContextCategories tags={contextTags} onTags={setContextTags} appearance="record" />
            </div>
          )}

          {current === "Confirmar" && (
            <div className={withStyles(viewStyles, "emotion-review")}>
              <div className={withStyles(viewStyles, "patient-step-heading")}>
                <h2>Revise antes de salvar</h2>
                <p className={withStyles(viewStyles, "hint")}>Se precisar, volte uma etapa e ajuste o registro.</p>
              </div>
              <div className={withStyles(viewStyles, "emotion-review-row")}>
                <span>Emoção</span>
                <strong>{emotion?.name}{variantName ? ` · ${variantName}` : ""}</strong>
              </div>
              <div className={withStyles(viewStyles, "emotion-review-row")}>
                <span>Intensidade</span>
                <strong>{intensityLabels[intensity]} · {intensity}/5</strong>
              </div>
              <div className={withStyles(viewStyles, "emotion-review-row")}>
                <span>Áreas</span>
                <strong>{contextTags.map((tag) => contextLabels[tag] ?? tag).join(", ")}</strong>
              </div>
              <p className={withStyles(viewStyles, "hint")}>O texto e as categorias deste registro estarão disponíveis para quem acompanha você, conforme o vínculo ativo.</p>
              {context && (
                <div className={withStyles(viewStyles, "emotion-review-context")}>
                  <span>Contexto</span>
                  <p>{context}</p>
                </div>
              )}
            </div>
          )}
        </fieldset>

        <div className={withStyles(viewStyles, "row spread emotion-flow-actions")}>
          <Button
            type="button"
            variant="outline"
            disabled={step === 0 || busy || pending}
            onClick={() => {
              setError("");
              setStep((value) => value - 1);
            }}
          >
            Voltar
          </Button>
          <Button type="submit" disabled={!selected || busy || pending || (current === "Detalhar emoção" && !variantName)}>
            {busy ? "Salvando…" : current === "Confirmar" ? pending ? "Tentar salvar novamente" : "Salvar registro" : "Continuar"}
            {current !== "Confirmar" && <ArrowRight />}
          </Button>
        </div>
        {error && <Message error>{error}</Message>}
      </form>
    </Resource>
  );
}
