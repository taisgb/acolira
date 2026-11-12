/**
 * Fuso horário do usuário: decisão de sincronização, lista de fusos e textos.
 * Módulo puro e sem dependências: a mesma cópia existe em apps/web/src/lib/time-zone.ts.
 */
export type TimeZoneSource = "DEVICE" | "MANUAL";
export type TimeZoneProfile = { timeZone?: string | null; timeZoneSource?: TimeZoneSource | null };
export type TimeZoneOption = { id: string; label: string; brazil: boolean };

const SHAPE = /^(?:UTC|[A-Z][A-Za-z]+(?:\/[A-Za-z0-9_+-]+){1,2})$/;

/** Nome IANA plausível (Área/Local ou UTC) aceito pelo motor Intl do aparelho. */
export function isPlausibleTimeZone(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 64 || !SHAPE.test(value) || /^(?:Etc|SystemV|posix|right)\//.test(value)) return false;
  try { new Intl.DateTimeFormat("en-US", { timeZone: value }); return true; } catch { return false; }
}

/** Fuso atual do aparelho, ou null quando indisponível/implausível. */
export function getDeviceTimeZone(): string | null {
  try {
    const value = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return isPlausibleTimeZone(value) ? value : null;
  } catch { return null; }
}

/**
 * Decide se o fuso do aparelho deve ser enviado como DEVICE.
 * Nunca sobrepõe ajuste manual, ignora valor inválido, não repete o último enviado nem o que o perfil já tem.
 */
export function shouldSyncDeviceTimeZone(profile: TimeZoneProfile | null | undefined, deviceTz: string | null | undefined, lastSent: string | null | undefined): boolean {
  if (!isPlausibleTimeZone(deviceTz)) return false;
  if (profile?.timeZoneSource === "MANUAL") return false;
  if (lastSent === deviceTz) return false;
  if (profile?.timeZone === deviceTz) return false;
  return true;
}

export const BRAZIL_TIME_ZONES: readonly { id: string; name: string }[] = [
  { id: "America/Sao_Paulo", name: "Brasília" },
  { id: "America/Manaus", name: "Manaus" },
  { id: "America/Noronha", name: "Fernando de Noronha" },
  { id: "America/Rio_Branco", name: "Rio Branco" },
  { id: "America/Cuiaba", name: "Cuiabá" },
  { id: "America/Campo_Grande", name: "Campo Grande" },
  { id: "America/Belem", name: "Belém" },
  { id: "America/Fortaleza", name: "Fortaleza" },
  { id: "America/Recife", name: "Recife" },
  { id: "America/Bahia", name: "Salvador" },
  { id: "America/Maceio", name: "Maceió" },
  { id: "America/Araguaina", name: "Araguaína" },
  { id: "America/Santarem", name: "Santarém" },
  { id: "America/Porto_Velho", name: "Porto Velho" },
  { id: "America/Boa_Vista", name: "Boa Vista" },
  { id: "America/Eirunepe", name: "Eirunepé" },
];

const brazilById = new Map(BRAZIL_TIME_ZONES.map(zone => [zone.id, zone.name] as const));

export function timeZoneLabel(id: string): string {
  const name = brazilById.get(id);
  return name ? `${name} (${id})` : id.replace(/_/g, " ");
}

function supportedZones(): string[] | null {
  try {
    const supported = (Intl as unknown as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf;
    const list = typeof supported === "function" ? supported("timeZone") : null;
    return Array.isArray(list) && list.length > 0 ? list : null;
  } catch { return null; }
}

/** Lista de fusos: Brasil primeiro (com nomes em português), depois os demais. Sem `supportedValuesOf`, só Brasil + UTC. */
export function buildTimeZoneOptions(supported: readonly string[] | null = supportedZones()): TimeZoneOption[] {
  const brazil: TimeZoneOption[] = BRAZIL_TIME_ZONES.map(zone => ({ id: zone.id, label: timeZoneLabel(zone.id), brazil: true }));
  const others = new Set<string>(["UTC"]);
  for (const id of supported ?? []) if (!brazilById.has(id) && isPlausibleTimeZone(id)) others.add(id);
  const rest: TimeZoneOption[] = [...others].sort((a, b) => (a === "UTC" ? -1 : b === "UTC" ? 1 : a.localeCompare(b))).map(id => ({ id, label: timeZoneLabel(id), brazil: false }));
  return [...brazil, ...rest];
}

const fold = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/_/g, " ").trim();

/** Filtro sem distinção de acentos/caixa por nome ou identificador. */
export function filterTimeZones(options: readonly TimeZoneOption[], query: string): TimeZoneOption[] {
  const term = fold(query);
  if (!term) return [...options];
  return options.filter(option => fold(option.label).includes(term) || fold(option.id).includes(term));
}

/** Descrição do fuso em uso e de sua origem. */
export function describeTimeZone(profile: TimeZoneProfile | null | undefined, deviceTz: string | null): { zone: string | null; origin: string } {
  const manual = profile?.timeZoneSource === "MANUAL";
  const zone = profile?.timeZone ?? deviceTz;
  return { zone: zone ? timeZoneLabel(zone) : null, origin: manual ? "Definido manualmente" : "Automático (do aparelho)" };
}

export const TIME_ZONE_EXPLANATION = "O fuso define em que dia seus registros são contados, nos gráficos e nos relatórios.";

/** Mensagem para falha ao salvar o fuso, a partir do status HTTP (0/indefinido = sem conexão). */
export function timeZoneErrorMessage(status: number | null | undefined): string {
  if (status === 400) return "Este fuso horário não é válido. Escolha outro da lista.";
  if (status === 403) return "Esta conta não pode alterar o fuso horário.";
  if (status === 429) return "Muitas alterações em pouco tempo. Aguarde alguns minutos e tente de novo.";
  return "Não foi possível salvar agora. Verifique a conexão e tente novamente.";
}

export type TimeZoneView = { timeZone: string | null; source: TimeZoneSource | null };

/**
 * Sincronizador do fuso do aparelho. Guarda na memória (por conta) o último valor enviado, evita chamadas simultâneas
 * e permite no máximo um envio por mudança. Falha de rede/servidor libera uma nova tentativa na próxima ocasião;
 * recusa do servidor (4xx) não é repetida para o mesmo valor. Erros nunca são propagados nem registrados.
 */
export function createDeviceTimeZoneSync(deps: { device: () => string | null; put: (timeZone: string) => Promise<TimeZoneView> }) {
  let last: { account: string; timeZone: string } | null = null;
  let busy = false;
  return {
    async run(account: string, profile: TimeZoneProfile | null | undefined): Promise<TimeZoneView | null> {
      if (busy) return null;
      const device = deps.device();
      if (!shouldSyncDeviceTimeZone(profile, device, last?.account === account ? last.timeZone : null)) return null;
      busy = true;
      last = { account, timeZone: device as string };
      try {
        return await deps.put(device as string);
      } catch (error) {
        const status = (error as { status?: unknown } | null)?.status;
        if (!(typeof status === "number" && status >= 400 && status < 500)) last = null;
        return null;
      } finally {
        busy = false;
      }
    },
    reset() { last = null; },
  };
}
