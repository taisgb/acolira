import { beforeEach, expect, it, vi } from "vitest";
const jar = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn(), delete: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => jar }));
import { POST } from "../../src/app/api/session/route";
beforeEach(() => {
  vi.restoreAllMocks();
  jar.get.mockReset();
  jar.set.mockReset();
  jar.delete.mockReset();
  vi.stubEnv("WEB_ORIGIN", "http://localhost:5173");
});
function req(body: unknown, origin = "http://localhost:5173") {
  return new Request("http://localhost:5173/api/session", {
    method: "POST",
    headers: { origin, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}
it("never returns access or refresh tokens to browser JavaScript", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      Response.json({
        accessToken: "secret-access",
        refreshToken: "secret-refresh",
        expiresIn: 600,
        refreshExpiresAt: "2030-01-01T00:00:00.000Z",
      }),
    ),
  );
  const response = await POST(
    req({
      action: "login",
      email: "patient@example.test",
      password: "example-password",
    }),
  );
  expect(await response.json()).toEqual({ ok: true });
  expect(jar.set).toHaveBeenCalledWith(
    expect.any(String),
    "secret-refresh",
    expect.objectContaining({ httpOnly: true, sameSite: "strict", path: "/" }),
  );
  expect(response.headers.get("cache-control")).toBe("no-store");
});
it("rejects cross-origin login before calling the API", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  expect(
    (await POST(req({ action: "login" }, "https://attacker.test"))).status,
  ).toBe(403);
  expect(fetch).not.toHaveBeenCalled();
});
it("does not rotate refresh when another tab already refreshed the access cookie", async () => {
  jar.get.mockReturnValue({ value: "access" });
  const fetch = vi.fn().mockResolvedValue(Response.json({ id: "own" }));
  vi.stubGlobal("fetch", fetch);
  expect((await POST(req({ action: "refresh" }))).status).toBe(200);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(String(fetch.mock.calls[0]?.[0])).toMatch(/\/me$/);
  expect(jar.set).not.toHaveBeenCalled();
});
it("revokes the refresh family when logout starts with an expired access token", async () => {
  jar.get.mockImplementation((name: string) => ({
    value: name.includes("refresh") ? "old-refresh" : "expired-access",
  }));
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({ code: "AUTHENTICATION_REQUIRED" }, { status: 401 }),
    )
    .mockResolvedValueOnce(
      Response.json({
        accessToken: "new-access",
        refreshToken: "new-refresh",
        expiresIn: 600,
        refreshExpiresAt: "2030-01-01T00:00:00Z",
      }),
    )
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetch);
  expect((await POST(req({ action: "logout" }))).status).toBe(200);
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(String(fetch.mock.calls[1]?.[0])).toMatch(/\/auth\/refresh$/);
  expect(String(fetch.mock.calls[2]?.[0])).toMatch(/\/auth\/logout$/);
  expect(jar.delete).toHaveBeenCalledTimes(2);
});
it("revokes every server session and clears both cookies on logout-all", async () => {
  jar.get.mockImplementation((name: string) =>
    name.includes("access") ? { value: "access-token" } : undefined,
  );
  const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetch);
  const response = await POST(req({ action: "logout-all" }));
  expect(response.status).toBe(200);
  expect(String(fetch.mock.calls[0]?.[0])).toMatch(/\/auth\/logout-all$/);
  expect(jar.delete).toHaveBeenCalledTimes(2);
});

it.each([401,429,503])("never confirms global logout on upstream %s", async status => {
  jar.get.mockImplementation((name: string) => name.includes("access") ? {value:"access"} : undefined);
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null,{status})));
  const response = await POST(req({action:"logout-all"}));
  expect(response.status).toBe(status); expect(await response.json()).toEqual({code:"GLOBAL_LOGOUT_FAILED"});
  expect(jar.delete).not.toHaveBeenCalled();
});
it.each([new TypeError("network"), new DOMException("timeout","TimeoutError")])("does not clear sessions or claim success after transport failure", async error => {
  jar.get.mockReturnValue({value:"access"}); vi.stubGlobal("fetch",vi.fn().mockRejectedValue(error));
  expect((await POST(req({action:"logout-all"}))).status).toBe(503); expect(jar.delete).not.toHaveBeenCalled();
});
it("rotates then retries global logout after expired access", async () => {
  jar.get.mockReturnValue({value:"token"});
  const fetch = vi.fn().mockResolvedValueOnce(new Response(null,{status:401})).mockResolvedValueOnce(Response.json({accessToken:"next",refreshToken:"replacement",expiresIn:600,refreshExpiresAt:"2030-01-01T00:00:00Z"})).mockResolvedValueOnce(new Response(null,{status:204}));
  vi.stubGlobal("fetch",fetch);
  expect((await POST(req({action:"logout-all"}))).status).toBe(200); expect(fetch).toHaveBeenCalledTimes(3); expect(jar.delete).toHaveBeenCalledTimes(2);
});
it("bounds a session body without Content-Length before upstream", async () => {
  const fetch=vi.fn();vi.stubGlobal("fetch",fetch);
  expect((await POST(req({action:"login",padding:"x".repeat(8192)}))).status).toBe(413);expect(fetch).not.toHaveBeenCalled();
});
