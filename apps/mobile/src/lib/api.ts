import { tokenStore } from "./token-store";
import type { AuthTokens } from "./types";
import { mobileEnvironment } from "./environment";

const API_BASE = `${mobileEnvironment.apiOrigin}/api/v1`;
const friendly: Record<string, string> = {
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
  NETWORK_TIMEOUT: "A conexão demorou mais que o esperado. Tente novamente.",

  AUTHENTICATION_FAILED: "Confira seu e-mail e senha.",
  AUTHENTICATION_REQUIRED: "Sua sessão terminou. Entre novamente.",
  ACCESS_DENIED: "Você não possui acesso a este recurso.",
  RESOURCE_NOT_FOUND: "Este conteúdo não está disponível.",
  FEATURE_NOT_AVAILABLE: "Este recurso não está disponível para sua conta.",
  INVALID_IMAGE: "Use uma imagem PNG, JPG ou WebP de até 512 KB.",
  SLUG_UNAVAILABLE: "Esse endereço já está em uso. Escolha outro identificador.",
  RATE_LIMITED: "Muitas tentativas. Aguarde um pouco e tente novamente.",
  VERSION_CONFLICT: "Este conteúdo mudou. Atualize antes de tentar novamente.",
  NETWORK_UNAVAILABLE: "Não foi possível conectar ao Acolira. O serviço pode estar indisponível ou a conexão interrompida. Tente novamente.",
  EMAIL_NOT_VERIFIED: "Confirme seu e-mail para continuar.",
  FEEDBACK_UNAVAILABLE: "O canal de feedback está temporariamente indisponível. Tente novamente mais tarde.",
  FEEDBACK_NOT_CREATED: "Não foi possível registrar seu feedback. Tente novamente.",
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
async function fetchSafe(
  url: string,
  init: RequestInit
): Promise<Response> {
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, 20000);

  try {
    return await fetch(url, {
      ...init,
      signal: init.signal ?? controller.signal,
    });
  } catch (error) {
    if (__DEV__) {
      console.warn("[Acolira API] Falha de conexão", {
        method: init.method ?? "GET",
        timeout: timedOut && !init.signal,
        errorName:
          error instanceof Error ? error.name : "Unknown",
        errorMessage:
          error instanceof Error ? error.message : String(error),
      });
    }

    throw new ApiError(
      timedOut && !init.signal
        ? "NETWORK_TIMEOUT"
        : "NETWORK_UNAVAILABLE",
      0
    );
  } finally {
    clearTimeout(timer);
  }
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

export async function apiPdfBytes(path:string):Promise<Uint8Array<ArrayBuffer>> {
 const response=await authorizedResponse(path,{headers:{Accept:"application/pdf"}});
 const bytes=new Uint8Array(await response.arrayBuffer());
 if(!response.headers.get("content-type")?.includes("application/pdf")||bytes.length>2*1024*1024||String.fromCharCode(...bytes.slice(0,5))!=="%PDF-")throw new Error("O relatório recebido não é um PDF válido.");
 return bytes;
}

/** Authenticated bytes, kept only in memory; native Image requests cannot refresh sessions. */
export async function professionalLogoDataUri(path: "/patient/professional-space/logo" | "/me/professional-space/logo"): Promise<string> {
  const response = await authorizedResponse(path);
  const mime = response.headers.get("content-type")?.split(";")[0]?.trim();
  if (!mime || !["image/png", "image/jpeg", "image/webp"].includes(mime)) throw new Error("Formato de logo inválido.");
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (!bytes.length || bytes.length > 524288) throw new Error("Tamanho de logo inválido.");
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 8192) binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  return `data:${mime};base64,${btoa(binary)}`;
}

/** Private audio, supporting legacy WAV and AAC/M4A; no audio URL escapes the authenticated client. */
export async function apiAudioBytes(path:string):Promise<ArrayBuffer> {
 const response=await authorizedResponse(path,{headers:{Accept:'audio/mp4, audio/wav'}});
 const type=response.headers.get('content-type')?.split(';')[0]?.trim();
 const sizeHeader=Number(response.headers.get('content-length')??0);
 if(!['audio/wav','audio/mp4'].includes(type??'')||sizeHeader>12582912)throw new Error('Áudio indisponível.');
 const bytes=await response.arrayBuffer();
 if(bytes.byteLength<44||bytes.byteLength>12582912)throw new Error('Áudio inválido.');
 const header=new Uint8Array(bytes,0,Math.min(16,bytes.byteLength));
 const ascii=(a:number,b:number)=>String.fromCharCode(...header.slice(a,b));
 const valid=type==='audio/wav'
  ? ascii(0,4)==='RIFF' && ascii(8,12)==='WAVE'
  : ascii(4,8)==='ftyp' && header[0]===0 && header[1]===0 && header[2]===0 && (header[3]??0)>=16;
 if(!valid)throw new Error('Áudio inválido.');
 return bytes;
}

/** Authenticated patient photo: decoded in memory; no public URL or disk cache. */
export async function privatePatientPhotoDataUri(path:string):Promise<string>{
  if(path!=="/me/patient-photo" &&
     !/^\/psychologist\/patients\/[0-9a-fA-F-]{36}\/photo$/.test(path))
    throw new Error("Caminho de imagem inválido.");
  const response=await authorizedResponse(path,{headers:{Accept:"image/webp"}});
  if(response.headers.get("content-type")?.split(";")[0]?.trim()!=="image/webp")
    throw new Error("Formato da imagem inválido.");
  const data=new Uint8Array(await response.arrayBuffer());
  if(data.length<12||data.length>131072||
     String.fromCharCode(...data.slice(0,4))!=="RIFF"||
     String.fromCharCode(...data.slice(8,12))!=="WEBP")
    throw new Error("Imagem inválida.");
  let binary="";
  for(let n=0;n<data.length;n+=8192)
    binary+=String.fromCharCode(...data.slice(n,n+8192));
  return `data:image/webp;base64,${btoa(binary)}`;
}

/** Private professional avatar. Never use a public URL or an unauthenticated Image request. */
export async function privateProfessionalPhotoDataUri():Promise<string>{
  const response=await authorizedResponse('/me/professional-photo',{headers:{Accept:'image/webp'}});
  if(response.headers.get('content-type')?.split(';')[0]?.trim()!=='image/webp')
    throw new Error('Formato de foto profissional inválido.');
  const bytes=new Uint8Array(await response.arrayBuffer());
  if(bytes.length<12||bytes.length>131072||
     String.fromCharCode(...bytes.slice(0,4))!=='RIFF'||
     String.fromCharCode(...bytes.slice(8,12))!=='WEBP')
    throw new Error('Imagem profissional inválida.');
  let binary='';
  for(let offset=0;offset<bytes.length;offset+=8192)
    binary+=String.fromCharCode(...bytes.subarray(offset,offset+8192));
  return `data:image/webp;base64,${btoa(binary)}`;
}
