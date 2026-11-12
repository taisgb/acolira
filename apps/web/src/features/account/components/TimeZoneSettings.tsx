"use client";

import { useMemo, useState } from "react";
import { resetToAutomaticTimeZone, putTimeZone } from "@/lib/device-time-zone";
import {
  TIME_ZONE_EXPLANATION, buildTimeZoneOptions, describeTimeZone, filterTimeZones, getDeviceTimeZone, timeZoneErrorMessage, timeZoneLabel,
} from "@/lib/time-zone";
import type { User } from "@/lib/types";
import { Button } from "@/shared/ui/Button/Button";
import { Message } from "@/shared/ui/Message";

const MAX_OPTIONS = 80;

/** Fuso horário da conta (paciente e psicóloga): mostra o fuso em uso, volta ao automático ou escolhe manualmente. */
export function TimeZoneSettings({ user, onChanged }: { user: User; onChanged: () => Promise<void> }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [picking, setPicking] = useState(false);
  const [query, setQuery] = useState("");
  const [choice, setChoice] = useState("");
  const options = useMemo(() => (picking ? buildTimeZoneOptions() : []), [picking]);
  const found = useMemo(() => filterTimeZones(options, query), [options, query]);
  const shown = found.slice(0, MAX_OPTIONS);
  const info = describeTimeZone(user, getDeviceTimeZone());
  const device = getDeviceTimeZone();

  async function save(action: () => Promise<{ timeZone: string | null }>) {
    if (saving) return;
    setSaving(true); setError(""); setSuccess("");
    try {
      const result = await action();
      await onChanged().catch(() => undefined);
      setPicking(false); setQuery(""); setChoice("");
      setSuccess(result.timeZone ? `Fuso atualizado: ${timeZoneLabel(result.timeZone)}.` : "Fuso automático ativado.");
    } catch (cause) {
      setError(timeZoneErrorMessage((cause as { status?: number } | null)?.status));
    } finally {
      setSaving(false);
    }
  }

  const selected = choice && shown.some(option => option.id === choice) ? choice : "";

  return (
    <div className="stack account-form">
      <div role="status" aria-live="polite">
        <p><strong>{info.zone ?? "Ainda não definido"}</strong></p>
        <p className="hint">{info.origin}</p>
      </div>
      <p className="hint account-section-copy">{TIME_ZONE_EXPLANATION}</p>
      {error && <Message error>{error}</Message>}
      {success && <Message>{success}</Message>}
      <div className="row">
        <Button type="button" variant="outline" disabled={saving} onClick={() => void save(resetToAutomaticTimeZone)}>
          {saving ? "Salvando..." : "Usar o fuso do aparelho"}
        </Button>
        <Button type="button" variant="outline" disabled={saving} aria-expanded={picking} onClick={() => setPicking(value => !value)}>
          Escolher manualmente
        </Button>
      </div>
      {device && <span className="hint">Fuso do aparelho: {timeZoneLabel(device)}</span>}
      {picking && (
        <>
          <label>
            Buscar fuso horário
            <input type="search" value={query} maxLength={64} placeholder="Cidade ou fuso (ex.: Manaus)" onChange={event => setQuery(event.target.value)} disabled={saving} />
          </label>
          {shown.length === 0 ? <p className="hint">Nenhum fuso encontrado. Tente outro termo.</p> : (
            <label>
              Fusos encontrados
              <select size={Math.min(8, shown.length + 1)} value={selected} onChange={event => setChoice(event.target.value)} disabled={saving}>
                {shown.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
              </select>
            </label>
          )}
          {found.length > MAX_OPTIONS && <span className="hint">Mostrando {MAX_OPTIONS} de {found.length}. Refine a busca para ver outros.</span>}
          <Button type="button" disabled={saving || !selected} onClick={() => void save(() => putTimeZone(selected, "MANUAL"))}>
            {saving ? "Salvando..." : "Salvar fuso escolhido"}
          </Button>
        </>
      )}
    </div>
  );
}
