"use client";

import { useId } from "react";
import styles from "./CustomAccentColorField.module.css";

const VALID_HEX = /^#[\dA-Fa-f]{6}$/;
const DEFAULT_COLOR = "#365D4C";

type CustomAccentColorFieldProps = {
  /** Rascunho controlado pelo formulário existente. Pode estar incompleto enquanto é digitado. */
  value: string | null | undefined;
  /** Não salva nem faz requisição: a tela continua responsável por persistir o formulário. */
  onChange: (next: string) => void;
  /** Já inclui enabled, customColorEnabled e busy, calculados pela tela. */
  disabled?: boolean;
  /** Cor do tema pronto selecionado. Usada como fallback quando o HEX é removido. */
  fallbackColor: string;
  /** Cor efetiva calculada pelo gerador existente de paletas (pode ser escurecida). */
  appliedColor?: string | null;
  /** Mensagem apresentada somente quando o plano não autoriza a funcionalidade. */
  unavailable?: boolean;
};

/** Apenas apresentação: não altera permissões, contratos, APIs nem a regra de contraste. */
export function CustomAccentColorField({
  value,
  onChange,
  disabled = false,
  fallbackColor,
  appliedColor,
  unavailable = false,
}: CustomAccentColorFieldProps) {
  const inputId = useId();
  const hintId = useId();
  const raw = value ?? "";
  const normalized = raw.trim();
  const empty = normalized.length === 0;
  const valid = VALID_HEX.test(normalized);
  const invalid = !empty && !valid;
  const fallback = VALID_HEX.test(fallbackColor) ? fallbackColor : DEFAULT_COLOR;
  const pickerColor = valid ? normalized : fallback;
  const previewColor = valid && appliedColor && VALID_HEX.test(appliedColor)
    ? appliedColor
    : valid ? normalized : fallback;
  const adjusted = valid && previewColor.toUpperCase() !== normalized.toUpperCase();

  return (
    <div className={styles.group}>
      <label className={styles.label} htmlFor={inputId}>Cor personalizada (HEX)</label>
      <div className={`${styles.panel} ${disabled ? styles.panelDisabled : ""}`}>
        <div className={styles.controls}>
          <div className={`${styles.hexInputWrap} ${invalid ? styles.hexInputError : ""}`}>
            <span className={styles.prefix} aria-hidden="true">HEX</span>
            <input
              id={inputId}
              className={styles.hexInput}
              name="accentHex"
              type="text"
              inputMode="text"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={7}
              placeholder="#365D4C"
              value={raw}
              onChange={(event) => onChange(event.target.value)}
              onBlur={() => { if (valid && raw !== normalized.toUpperCase()) onChange(normalized.toUpperCase()); }}
              aria-invalid={invalid}
              aria-describedby={hintId}
              disabled={disabled}
            />
          </div>
          <div className={styles.picker} title="Escolher cor personalizada">
            <span className={styles.pickerSwatch} style={{ backgroundColor: pickerColor }} aria-hidden="true" />
            <input
              className={styles.nativePicker}
              type="color"
              value={pickerColor}
              onChange={(event) => onChange(event.target.value.toUpperCase())}
              aria-label="Escolher cor na paleta de cores"
              disabled={disabled}
            />
          </div>
        </div>

        <div className={styles.previewLine}>
          <span className={styles.previewTitle}>{valid ? "Cor aplicada" : "Prévia"}</span>
          <span className={styles.previewCode}>{previewColor.toUpperCase()}</span>
        </div>
        <div
          className={styles.previewBar}
          style={{ backgroundColor: previewColor }}
          role="img"
          aria-label={`Prévia da cor ${previewColor.toUpperCase()}`}
        />
        <p id={hintId} className={`${styles.hint} ${invalid ? styles.error : ""}`} aria-live="polite">
          {unavailable
            ? "A cor personalizada está indisponível no seu plano. A cor salva será preservada."
            : invalid
              ? "Informe uma cor válida no formato #RRGGBB, por exemplo #365D4C."
              : adjusted
                ? "Para manter a leitura, o Acolira ajusta automaticamente tons muito claros. Apague o HEX para usar a paleta pronta."
                : valid
                  ? "Cor personalizada selecionada. Apague o HEX para voltar à paleta pronta."
                  : "Digite uma cor #RRGGBB ou toque no quadrado para escolhê-la."}
        </p>
      </div>
    </div>
  );
}
