import { BodyReadError, readBoundedBody } from "@/lib/request-body";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  accessCookie,
  permittedPath,
  publicPath,
  sameOrigin,
  upstream,
} from "@/lib/gateway";
export const dynamic = "force-dynamic";
const fail = (code: string, status: number) =>
  NextResponse.json(
    { code },
    { status, headers: { "Cache-Control": "no-store" } },
  );
async function handler(
  request: Request,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const path = "/" + (await params).path.join("/");
  if (!permittedPath(path)) return fail("RESOURCE_NOT_FOUND", 404);
  if (request.method !== "GET" && !sameOrigin(request))
    return fail("ORIGIN_DENIED", 403);
  const token = (await cookies()).get(accessCookie)?.value;
  if (!token && !publicPath(path)) return fail("AUTHENTICATION_REQUIRED", 401);
  try {
    const headers = new Headers();
    if (token) headers.set("Authorization", `Bearer ${token}`);
    for (const key of ["content-type", "idempotency-key"]) {
      const value = request.headers.get(key);
      if (value) headers.set(key, value);
    }
    const limit = path === "/session-items/audio" ? 5242880 : path === "/me/professional-space/logo" ? 524288 : 65536;
    if (Number(request.headers.get("content-length") || 0) > limit)
      return fail("REQUEST_TOO_LARGE", 413);
    const body = request.method === "GET" ? undefined : await readBoundedBody(request, limit);
    const response = await upstream(path + new URL(request.url).search, {
      method: request.method,
      headers,
      body: body as BodyInit | undefined,
    }, request);
    const outgoing = new Headers({
      "Cache-Control": "private, no-store",
      Vary: "Cookie",
      "X-Content-Type-Options": "nosniff",
    });
    for (const key of ["content-type", "content-disposition", "content-length", "retry-after"]) {
      const value = response.headers.get(key);
      if (value) outgoing.set(key, value);
    }
    return new Response(response.body, {
      status: response.status,
      headers: outgoing,
    });
  } catch (error) {
    if (error instanceof BodyReadError) return fail(error.code, error.status);
    return fail("API_UNAVAILABLE", 503);
  }
}
export {
  handler as GET,
  handler as POST,
  handler as PUT,
  handler as PATCH,
  handler as DELETE,
};
