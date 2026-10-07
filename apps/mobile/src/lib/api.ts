import { tokenStore } from "./token-store";
import type { AuthTokens } from "./types";
import { mobileEnvironment } from "./environment";

const API_BASE = `${mobileEnvironment.apiOrigin}/api/v1`;
const friendly: Record<string, string> = {
  AUTHENTICATION_FAILED: "Confira seu e-mail e senha.",
  AUTHENTICATION_REQUIRED: "Sua sessão terminou. Entre novamente.",
  ACCESS_DENIED: "Você não possui acesso a este recurso.",
  RESOURCE_NOT_FOUND: "Este conteúdo não está disponível.",
  FEATURE_NOT_AVAILABLE: "Este recurso não está disponível para sua conta.",
  INVALID_IMAGE: "Use uma imagem PNG, JPG ou WebP de até 512 KB.",
  SLUG_UNAVAILABLE: "Esse endereço já está em uso. Escolha outro identificador.",
  RATE_LIMITED: "Muitas tentativas. Aguarde um pouco e tente novamente.",
  VERSION_CONFLICT: "Este conteúdo mudou. Atualize antes de tentar novamente.",
  NETWORK_UNAVAILABLE: "Sem conexão com o Acolira. Verifique sua internet e tente novamente.",
  EMAIL_NOT_VERIFIED: "Confirme seu e-mail para continuar.",
};

export class ApiError extends Error {
  constructor(public code: string, public status: number) { super(friendly[code] ?? "Não foi possível concluir. Tente novamente."); }
}
let accessToken: string | null = null;
let refreshPromise: Promise<boolean> | null = null;
export function setAccessToken(token: string | null) { accessToken = token; }
export function authenticatedAssetSource(path: string) {
  const headers = accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined;
  return { uri: `${API_BASE}${path}`, ...(headers ? { headers } : {}) };
}
async function parseError(response: Response) {
  const body = await response.json().catch(() => ({ code: "API_UNAVAILABLE" }));
  return new ApiError(typeof body.code === "string" ? body.code : "API_UNAVAILABLE", response.status);
}
async function fetchSafe(url:string,init:RequestInit) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try { return await fetch(url,{...init,signal:init.signal ?? controller.signal}); }
  catch { throw new ApiError("NETWORK_UNAVAILABLE",0); }
  finally { clearTimeout(timer); }
}
async function rotateRefreshToken(): Promise<boolean> {
  const refreshToken = await tokenStore.readRefreshToken();
  if (!refreshToken) return false;
  const response = await fetchSafe(`${API_BASE}/auth/refresh`, { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({refreshToken}) });
  if (!response.ok) {
    setAccessToken(null);
    const error = await parseError(response);
    if (response.status === 401 && ["INVALID_REFRESH_TOKEN"].includes(error.code)) {
      await tokenStore.clear(); return false;
    }
    throw error;
  }
  const tokens=(await response.json()) as AuthTokens; setAccessToken(tokens.accessToken); await tokenStore.writeRefreshToken(tokens.refreshToken,tokens.refreshExpiresAt); return true;
}
export async function restoreSession() {
  if (!refreshPromise) refreshPromise=rotateRefreshToken().finally(()=>{refreshPromise=null;});
  return refreshPromise;
}
export async function saveLoginTokens(tokens:AuthTokens) { setAccessToken(tokens.accessToken); await tokenStore.writeRefreshToken(tokens.refreshToken,tokens.refreshExpiresAt); }
export async function clearSession() { setAccessToken(null); await tokenStore.clear(); }
async function authorizedResponse(path:string,init:RequestInit={},retry=true):Promise<Response> {
  const headers=new Headers(init.headers); if(init.body&&!headers.has("Content-Type"))headers.set("Content-Type","application/json"); if(accessToken)headers.set("Authorization",`Bearer ${accessToken}`);
  const response=await fetchSafe(`${API_BASE}${path}`,{...init,headers});
  if(response.status===401&&retry){if(!refreshPromise)refreshPromise=rotateRefreshToken().finally(()=>{refreshPromise=null;});if(await refreshPromise)return authorizedResponse(path,init,false);}
  if(!response.ok)throw await parseError(response); return response;
}
export async function api<T>(path:string,init:RequestInit={}):Promise<T>{const response=await authorizedResponse(path,init);if(response.status===204)return undefined as T;return response.json() as Promise<T>;}
export async function apiBinary<T>(path:string,body:ArrayBuffer,contentType:string):Promise<T>{let response:Response;try{response=await authorizedResponse(path,{method:"POST",headers:{"Content-Type":contentType},body:body as unknown as BodyInit});}catch(e){if(!(e instanceof ApiError)||e.code!=="NETWORK_UNAVAILABLE")throw e;response=await authorizedResponse(path,{method:"POST",headers:{"Content-Type":contentType},body:body as unknown as BodyInit});}if(response.status===204)return undefined as T;return response.json() as Promise<T>;}
export async function publicApi<T>(path:string,init:RequestInit={}):Promise<T>{const headers=new Headers(init.headers);if(init.body&&!headers.has("Content-Type"))headers.set("Content-Type","application/json");const response=await fetchSafe(`${API_BASE}${path}`,{...init,headers});if(!response.ok)throw await parseError(response);if(response.status===204)return undefined as T;return response.json() as Promise<T>;}
