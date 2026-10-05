import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { BodyReadError, readBoundedBody } from "@/lib/request-body";
import {
  upstream,
  sameOrigin,
  cookieOptions,
  accessCookie,
  refreshCookie,
} from "@/lib/gateway";
export const dynamic = "force-dynamic";
const tokens = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  expiresIn: z.number(),
  refreshExpiresAt: z.string(),
});
const reply = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
export async function POST(request: Request) {
  const callUpstream = (path: string, init: RequestInit = {}) => upstream(path, init, request);
  if (!sameOrigin(request)) return reply({ code: "ORIGIN_DENIED" }, 403);
  if (Number(request.headers.get("content-length") || 0) > 4096)
    return reply({ code: "REQUEST_TOO_LARGE" }, 413);
  try {
    const jar = await cookies();
    const input = z
      .object({
        action: z.enum([
          "login",
          "admin-login",
          "refresh",
          "logout",
          "logout-all",
          "register-invitation",
        ]),
        token: z
          .string()
          .regex(/^[A-Za-z0-9_-]{43}$/)
          .optional(),
        displayName: z.string().trim().min(1).max(100).optional(),
        email: z.string().max(254).optional(),
        password: z.string().max(128).optional(),
        code: z.string().max(6).optional(),
      })
      .parse(JSON.parse(new TextDecoder().decode(await readBoundedBody(request, 4096))));
    let access = jar.get(accessCookie)?.value;
    if (input.action === "logout-all") {
      let result = access ? await callUpstream("/auth/logout-all", {
        method: "POST",
        headers: { Authorization: `Bearer ${access}` },
      }) : new Response(null, { status: 401 });
      const refresh = jar.get(refreshCookie)?.value;
      if (result.status === 401 && refresh) {
        const renewed = await callUpstream("/auth/refresh", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refreshToken: refresh }),
        });
        if (!renewed.ok) return reply({ code: "GLOBAL_LOGOUT_FAILED" }, renewed.status);
        const value = tokens.parse(await renewed.json());
        jar.set(accessCookie, value.accessToken, { ...cookieOptions, maxAge: value.expiresIn });
        jar.set(refreshCookie, value.refreshToken, { ...cookieOptions, expires: new Date(value.refreshExpiresAt) });
        result = await callUpstream("/auth/logout-all", {
          method: "POST", headers: { Authorization: `Bearer ${value.accessToken}` },
        });
      }
      if (!result.ok) return reply({ code: "GLOBAL_LOGOUT_FAILED" }, result.status);
      jar.delete(accessCookie);
      jar.delete(refreshCookie);
      return reply({ ok: true });
    }
    if (input.action === "logout") {
      let revoked = false;
      if (access) {
        const result = await callUpstream("/auth/logout", {
          method: "POST",
          headers: { Authorization: `Bearer ${access}` },
        });
        if (result.ok) revoked = true;
        else if (result.status === 401) access = undefined;
        else return reply({ code: "LOGOUT_FAILED" }, 503);
      }
      if (!revoked && !access && jar.get(refreshCookie)?.value) {
        const renewed = await callUpstream("/auth/refresh", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refreshToken: jar.get(refreshCookie)!.value }),
        });
        if (renewed.ok) {
          const value = tokens.parse(await renewed.json());
          access = value.accessToken;
          jar.set(accessCookie, value.accessToken, {
            ...cookieOptions,
            maxAge: value.expiresIn,
          });
          jar.set(refreshCookie, value.refreshToken, {
            ...cookieOptions,
            expires: new Date(value.refreshExpiresAt),
          });
        } else if (renewed.status !== 401)
          return reply({ code: "LOGOUT_FAILED" }, 503);
      }
      if (access && !revoked) {
        const result = await callUpstream("/auth/logout", {
          method: "POST",
          headers: { Authorization: `Bearer ${access}` },
        });
        if (!result.ok && result.status !== 401)
          return reply({ code: "LOGOUT_FAILED" }, 503);
      }
      jar.delete(accessCookie);
      jar.delete(refreshCookie);
      return reply({ ok: true });
    }
    if (input.action === "refresh" && access) {
      const check = await callUpstream("/me", {
        headers: { Authorization: `Bearer ${access}` },
      });
      if (check.ok) return reply({ ok: true });
      if (check.status !== 401) return reply({ code: "API_UNAVAILABLE" }, 503);
    }
    const refresh = jar.get(refreshCookie)?.value;
    if (input.action === "refresh" && !refresh)
      return reply({ code: "AUTHENTICATION_REQUIRED" }, 401);
    const path =
      input.action === "register-invitation"
        ? "/auth/register-invitation"
        : input.action === "refresh"
          ? "/auth/refresh"
          : input.action === "admin-login"
            ? "/admin/auth/login"
            : "/auth/login";
    const body =
      input.action === "register-invitation"
        ? {
            token: input.token,
            displayName: input.displayName,
            password: input.password,
          }
        : input.action === "refresh"
          ? { refreshToken: refresh }
          : {
              email: input.email,
              password: input.password,
              ...(input.action === "admin-login" ? { code: input.code } : {}),
            };
    const res = await callUpstream(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      if (input.action === "register-invitation") {
        const failure = await res.json();
        const allowed = new Set([
          "INVITATION_INVALID",
          "INVITATION_EXPIRED",
          "INVITATION_ACCEPTED",
          "INVITATION_CANCELED",
          "INVITATION_BETA_ENDED",
          "INVITATION_LOGIN_REQUIRED",
          "INVITATION_ROLE_MISMATCH",
          "INVITATION_ACCOUNT_SUSPENDED",
          "INVITATION_UNAVAILABLE",
          "PATIENT_LIMIT_REACHED",
          "BETA_CHANGE_NOT_ALLOWED",
          "RATE_LIMITED",
        ]);
        return reply(
          {
            code: allowed.has(failure.code) ? failure.code : "API_UNAVAILABLE",
          },
          res.status,
        );
      }
      if (res.status === 401) {
        jar.delete(accessCookie);
        jar.delete(refreshCookie);
      }
      return reply(
        { code: res.status === 429 ? "RATE_LIMITED" : "AUTHENTICATION_FAILED" },
        res.status,
      );
    }
    const value = tokens.parse(await res.json());
    jar.set(accessCookie, value.accessToken, {
      ...cookieOptions,
      maxAge: value.expiresIn,
    });
    jar.set(refreshCookie, value.refreshToken, {
      ...cookieOptions,
      expires: new Date(value.refreshExpiresAt),
    });
    return reply({ ok: true });
  } catch (error) {
    if (error instanceof BodyReadError) return reply({ code: error.code }, error.status);
    if (error instanceof SyntaxError) return reply({ code: "INVALID_REQUEST" }, 400);
    return reply(
      {
        code:
          error instanceof z.ZodError ? "INVALID_REQUEST" : "API_UNAVAILABLE",
      },
      error instanceof z.ZodError ? 400 : 503,
    );
  }
}
