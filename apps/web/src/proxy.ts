import { NextResponse, type NextRequest } from "next/server";

// CSP aplicada (não mais Report-Only). Next.js só anexa o nonce aos próprios
// scripts inline quando a página é renderizada dinamicamente e encontra a
// política no cabeçalho da requisição; por isso o nonce nasce aqui, por
// requisição. style-src mantém 'unsafe-inline' (atributos style dos
// componentes); HSTS e upgrade de esquema ficam no ingress.
export function buildContentSecurityPolicy(nonce: string, dev = false): string {
  return [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "media-src 'self' blob:",
  ].join("; ");
}

export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const policy = buildContentSecurityPolicy(nonce, process.env.NODE_ENV === "development");
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", policy);
  return response;
}

export const config = {
  matcher: [
    {
      // Âncoras evitam que /apifoo ou /favicon.ico.html (servidos pela rota
      // catch-all como documento HTML) escapem da CSP.
      source: "/((?!api(?:/|$)|_next/static/|_next/image(?:/|$)|favicon\\.ico$).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
