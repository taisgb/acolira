"use client";
const messages: Record<string, string> = {
  PROFESSIONAL_CONTENT_REVIEW_REQUIRED: "Revise o conteúdo desta adaptação e confirme as condições de uso antes da indicação.",
  PROFESSIONAL_GUIDANCE_REQUIRED: "Confirme que a orientação prévia foi realizada com o paciente.",
  CUSTOM_INSTRUCTION_REQUIRED: "Inclua uma orientação breve para a primeira indicação desta ferramenta.",
  TOOL_DRAFT_INCOMPLETE: "Há uma resposta incompleta. O rascunho está salvo; revise as perguntas antes de concluir.",
  TOOL_PLAN_READ_ONLY: "O plano está em leitura durante a revisão. Use Ajustar plano para alterá-lo.",
  TOOL_REVIEW_REQUIRED: "Salve o plano e use Registrar tentativa para concluir a revisão.",
  TOOL_REQUIRED_ANSWER_MISSING: "Uma pergunta obrigatória está pendente. Revise as etapas ou salve como rascunho.",
  INVALID_TOOL_ANSWER: "Uma resposta ou referência precisa ser revista. O rascunho não foi confirmado como salvo.",
  TOOL_REVISION_CONFLICT: "Esta atividade mudou em outra sessão. Seu rascunho continua nesta tela; atualize antes de salvar novamente.",
  EMOTION_NOT_AVAILABLE: "O catálogo foi atualizado. Reabra a seleção e escolha uma emoção disponível. Seus registros anteriores foram preservados.",
  INVALID_EMOTION_VARIANT: "Revise a subemoção escolhida para esta emoção antes de continuar.",
  TOOL_SESSION_CLOSED: "Esta atividade já foi encerrada e suas respostas foram preservadas.",

  GLOBAL_LOGOUT_FAILED: "Não foi possível encerrar as outras sessões. Tente novamente ou saia apenas deste dispositivo.",
  AUTHENTICATION_FAILED:
    "Confira seu e-mail, senha e, se necessário, código de autenticação.",
  AUTHENTICATION_REQUIRED: "Sua sessão terminou. Entre novamente.",
  API_UNAVAILABLE:
    "Não foi possível conectar ao Acolira. Tente novamente em instantes.",
  ACCESS_DENIED: "Você não possui acesso a este recurso.",
  ORIGIN_DENIED: "Não foi possível validar a origem desta solicitação. Atualize a página e tente novamente.",
  RESOURCE_NOT_FOUND: "Este conteúdo não está disponível para sua conta.",
  AUDIO_EXPIRED: "Este áudio foi removido após o período de armazenamento.",
  AUDIO_DAILY_LIMIT_REACHED: "Você já gravou o áudio de hoje. Tente novamente amanhã ou registre por texto.",
  FEATURE_NOT_AVAILABLE: "Este recurso não está disponível no plano atual.",
  FEEDBACK_UNAVAILABLE: "O canal de feedback está temporariamente indisponível. Tente novamente mais tarde.",
  FEEDBACK_NOT_CREATED: "Não foi possível registrar seu feedback. Tente novamente.",
  RATE_LIMITED:
    "Muitas tentativas. Aguarde um pouco antes de tentar novamente.",
  VERSION_CONFLICT:
    "Este registro mudou. Atualize a página antes de editar novamente.",
  ACCOUNT_HAS_BILLING_OBLIGATIONS:
    "Resolva sua assinatura e os checkouts pendentes antes de desativar a conta.",
  EMAIL_NOT_VERIFIED:
    "Confirme seu e-mail em Conta e privacidade para acessar o acompanhamento e enviar convites. O acompanhamento básico está disponível em todos os planos.",
  SUBSCRIPTION_INACTIVE:
    "Sua assinatura ou período de teste não está ativo. Consulte Assinatura para regularizar o acesso.",
  PATIENT_LIMIT_REACHED:
    "Você atingiu o limite de pacientes ativos do seu plano. Para enviar outro convite, encerre um vínculo que não está mais em acompanhamento ou revise as condições da assinatura.",
  INVALID_CREDENTIALS: "Não foi possível confirmar suas credenciais.",
  INVALID_IMAGE: "Use uma imagem PNG, JPG ou WebP de até 512 KB.",
  SLUG_UNAVAILABLE: "Esse endereço já está em uso. Escolha outro identificador.",
};
export class ApiError extends Error {
  constructor(
    public code: string,
    public status: number,
  ) {
    super(
      messages[code] ||
        (status === 403
          ? "Não foi possível concluir esta ação com esta conta."
          : status === 429
            ? messages.RATE_LIMITED
            : "Não foi possível concluir. Confira os campos e tente novamente."),
    );
  }
}
let refreshPromise: Promise<Response> | null = null;
async function refresh(): Promise<Response> {
  const run = () =>
    fetch("/api/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "refresh" }),
    });
  if (!refreshPromise) {
    const pending = async () =>
      "locks" in navigator
        ? await navigator.locks.request("acolira-refresh", run)
        : await run();
    refreshPromise = pending().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}
export async function request(
  path: string,
  init: RequestInit = {},
  retry = true,
): Promise<Response> {
  const response = await fetch("/api/backend" + path, {
    ...init,
    cache: "no-store",
    headers: {
      ...(init.body && !(init.body instanceof Blob)
        ? { "Content-Type": "application/json" }
        : {}),
      ...init.headers,
    },
  });
  if (
    response.status === 401 &&
    retry &&
    !path.startsWith("/auth/password-recovery") &&
    path !== "/auth/register"
  ) {
    const renewed = await refresh();
    if (renewed.ok) return request(path, init, false);
    if (renewed.status !== 401)
      throw new ApiError("API_UNAVAILABLE", renewed.status);
    if (renewed.status === 401)
      window.dispatchEvent(new Event("acolira:signed-out"));
  }
  if (!response.ok) {
    const body = await response
      .json()
      .catch(() => ({ code: "API_UNAVAILABLE" }));
    throw new ApiError(body.code, response.status);
  }
  return response;
}
export async function api<T>(
  path: string,
  method = "GET",
  body?: unknown,
  headers?: Record<string, string>,
): Promise<T> {
  const res = await request(path, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
    headers,
  });
  return res.status === 204 ? (undefined as T) : res.json();
}
export async function session(body: unknown) {
  const res = await fetch("/api/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const data = await res.json();
    throw new ApiError(data.code, res.status);
  }
}
export async function download(path: string, name: string, body?: unknown) {
  const res = await request(path, {
    method: body ? "POST" : "GET",
    body: body ? JSON.stringify(body) : undefined,
  });
  const url = URL.createObjectURL(await res.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Downloads private legacy WAV or new AAC/M4A audio using the authenticated BFF. */
export async function authenticatedAudioBlobUrl(path:string):Promise<string> {
 const response=await request(path,{headers:{Accept:'audio/mp4, audio/wav'}});
 const type=response.headers.get('content-type')?.split(';')[0]?.trim();
 const length=Number(response.headers.get('content-length')??0);
 if(!['audio/wav','audio/mp4'].includes(type??'')||length>12582912)throw new Error('Áudio indisponível.');
 const bytes=await response.arrayBuffer();
 if(bytes.byteLength<44||bytes.byteLength>12582912)throw new Error('Áudio inválido.');
 const header=new Uint8Array(bytes,0,Math.min(16,bytes.byteLength));
 const ascii=(a:number,b:number)=>String.fromCharCode(...header.slice(a,b));
 const valid=type==='audio/wav'
  ? ascii(0,4)==='RIFF' && ascii(8,12)==='WAVE'
  : ascii(4,8)==='ftyp' && header[0]===0 && header[1]===0 && header[2]===0 && (header[3]??0)>=16;
 if(!valid)throw new Error('Áudio inválido.');
 return URL.createObjectURL(new Blob([bytes],{type}));
}
