"use client";
const messages: Record<string, string> = {
  GLOBAL_LOGOUT_FAILED: "Não foi possível encerrar as outras sessões. Tente novamente ou saia apenas deste dispositivo.",
  AUTHENTICATION_FAILED:
    "Confira seu e-mail, senha e, se necessário, código de autenticação.",
  AUTHENTICATION_REQUIRED: "Sua sessão terminou. Entre novamente.",
  API_UNAVAILABLE:
    "Não foi possível conectar ao Acolira. Tente novamente em instantes.",
  ACCESS_DENIED: "Você não possui acesso a este recurso.",
  RESOURCE_NOT_FOUND: "Este conteúdo não está disponível para sua conta.",
  FEATURE_NOT_AVAILABLE: "Este recurso não está disponível no plano atual.",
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
          ? "Seu acesso ou plano não permite esta ação."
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
