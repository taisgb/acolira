
import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { professionalSlugFromHostname } from "@/features/professional-space/model/professional-space";

// The browser cannot select a host, inject Authorization or read authentication tokens.
export function sameOrigin(request: Request): boolean {
  const isProduction = process.env.NODE_ENV === "production";

  const expected =
    process.env.WEB_ORIGIN ||
    (isProduction ? "" : "http://localhost:5173");

  const adminOrigin =
    process.env.ADMIN_WEB_ORIGIN ||
    (isProduction ? "" : "http://admin.localhost:5173");

  const origin = request.headers.get("origin");
  const fetchSite = request.headers.get("sec-fetch-site");

  // Preserve CSRF protection.
  if (!origin || fetchSite === "cross-site") {
    return false;
  }

  try {
    const supplied = new URL(origin);

    // Production requests must use HTTPS.
    if (isProduction && supplied.protocol !== "https:") {
      return false;
    }

    // Explicitly trusted application origins.
    if (expected && origin === expected) {
      return true;
    }

    // Explicitly trusted administration origin.
    if (adminOrigin && origin === adminOrigin) {
      return true;
    }

    const base =
      process.env.NEXT_PUBLIC_SPACE_DOMAIN ||
      "acolira.com.br";

    const expectedUrl = expected
      ? new URL(expected)
      : null;

    // Privileged admin hostname must not be accepted
    // through the professional-space wildcard.
    if (
      supplied.hostname.toLowerCase() ===
      `admin.${base.toLowerCase()}`
    ) {
      return false;
    }

    // Next.js development/proxy layers may normalize
    // request.url/Host to the root hostname even when
    // the browser uses a professional subdomain.
    if (
      !professionalSlugFromHostname(
        supplied.hostname,
        base,
      )
    ) {
      return false;
    }

    if (expectedUrl) {
      if (supplied.protocol !== expectedUrl.protocol) {
        return false;
      }

      if (supplied.port !== expectedUrl.port) {
        return false;
      }
    }

    return true;
  } catch {
    return false;
  }
}

export function permittedPath(path: string): boolean {
  return (
    /^\/(?:me(?:\/|$)|emotions(?:\/(?:psychoeducation|history))?$|emotional-records(?:\/|$)|session-items(?:\/|$)|care-goals(?:$|\/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}(?:\/(?:observations|check-ins))?$)|relationships(?:\/|$)|consents$|invitations(?:\/|$)|psychologist\/(?:dashboard$|patients(?:\/|$))|patient\/professional-space(?:\/|$)|feedback$|patient\/professional-spaces\/[a-z](?![a-z0-9-]*--)[a-z0-9-]{1,38}[a-z0-9]$|public\/professional-spaces(?:\/|$)|plans$|subscriptions\/me(?:\/|$)|billing\/(?:checkouts|events)(?:\/|$)|tools\/self-guided(?:\/|$)|therapeutic-tools(?:\/|$)|tool-(?:sessions|assignments|artifacts)(?:\/|$)|account-recovery\/(?:request|confirm)$|admin\/auth\/password-recovery\/(?:request|confirm)$|admin\/(?:overview|users|relationships|invitations|subscriptions|plans|audit|background-jobs|beta|feedback)(?:\/|$)|auth\/(?:register|password-recovery\/(?:request|confirm)|email-verification\/(?:request|confirm)|sessions(?:\/[^/]+)?|password|logout-all)$)/.test(
      path,
    ) &&
    !/[\\%?#]/.test(path) &&
    !path.split("/").some(
      (p) => p === "." || p === "..",
    ) &&
    // H-01: fetch() (WHATWG URL) silently drops TAB/LF/CR, so ".\t." would pass
    // the checks above and then become ".." upstream. Refuse control characters
    // and whitespace, and require the path to survive URL parsing unchanged.
    !hasControlOrSpace(path) &&
    unchangedByUrlParsing(path)
  );
}

function hasControlOrSpace(path: string): boolean {
  for (let i = 0; i < path.length; i++) {
    const code = path.charCodeAt(i);
    if (code <= 0x20 || (code >= 0x7f && code <= 0x9f)) return true;
  }
  return false;
}

function unchangedByUrlParsing(path: string): boolean {
  try {
    return new URL(path, "http://upstream.invalid").pathname === path;
  } catch {
    return false;
  }
}

export function publicPath(path: string) {
  return (
    [
      "/invitations/resolve",
      "/auth/register",
      "/admin/auth/password-recovery/request",
      "/admin/auth/password-recovery/confirm",
      "/auth/password-recovery/request",
      "/auth/password-recovery/confirm",
      "/account-recovery/request",
      "/account-recovery/confirm",
    ].includes(path) ||
    /^\/public\/professional-spaces\/[a-z](?![a-z0-9-]*--)[a-z0-9-]{1,38}[a-z0-9](?:\/logo)?$/.test(
      path,
    )
  );
}

export function isDeployedEnvironment() {
  return ["staging", "production"].includes(process.env.APP_ENV ?? "");
}

export async function upstream(
  path: string,
  init: RequestInit = {},
  request?: Request,
) {
  const base =
    process.env.API_INTERNAL_URL ||
    (process.env.NODE_ENV === "production"
      ? ""
      : "http://127.0.0.1:3000");

  if (!base) {
    throw Error("API_NOT_CONFIGURED");
  }

  const secret = process.env.BFF_ORIGIN_SECRET;

  // Ambientes implantados (staging/producao) falham fechado sem segredo forte:
  // sem ele a API nao distingue clientes e o rate limit agrupa todos pelo IP do ingress.
  if (isDeployedEnvironment() && (!secret || secret.length < 32)) {
    throw Error("BFF_ORIGIN_SECRET_NOT_CONFIGURED");
  }

  const headers = new Headers(init.headers);

  for (const name of [
    "x-acolira-client-ip",
    "x-acolira-origin-time",
    "x-acolira-origin-signature",
  ]) {
    headers.delete(name);
  }

  // Enable only behind an ingress that OVERWRITES
  // this header and blocks direct BFF access.
  const header =
    process.env.BFF_TRUSTED_CLIENT_IP_HEADER;

  const origin = header
    ? request?.headers.get(header)
    : null;

  if (
    origin &&
    isIP(origin) &&
    secret &&
    secret.length >= 32
  ) {
    const time = String(Date.now());

    headers.set("x-acolira-client-ip", origin);
    headers.set("x-acolira-origin-time", time);

    headers.set(
      "x-acolira-origin-signature",
      createHmac("sha256", secret)
        .update(
          `${time}\n${init.method || "GET"}\n/api/v1${path}\n${origin}`,
        )
        .digest("hex"),
    );
  }

  return fetch(`${base}/api/v1${path}`, {
    ...init,
    headers,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  });
}

export const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict" as const,
  path: "/",
};

export const accessCookie =
  process.env.NODE_ENV === "production"
    ? "__Host-acolira-access"
    : "acolira-access";

export const refreshCookie =
  process.env.NODE_ENV === "production"
    ? "__Host-acolira-refresh"
    : "acolira-refresh";
