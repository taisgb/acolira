
import { beforeEach, afterEach, expect, it, vi } from "vitest";

// Simula apenas a interface nativa necessária nos testes web.
// Evita carregar o código Flow do React Native.
vi.mock("react-native", () => ({
  Platform: {
    OS: "android",
    select: (options) => options.android ?? options.default,
  },
}));

// Simula o armazenamento seguro sem utilizar o dispositivo.
const store = vi.hoisted(() => ({
  readRefreshToken: vi.fn().mockResolvedValue("opaque"),
  clear: vi.fn(),
  writeRefreshToken: vi.fn(),
}));

vi.mock("../../../mobile/src/lib/token-store", () => ({
  tokenStore: store,
}));

import {
  restoreSession,
  setAccessToken,
} from "../../../mobile/src/lib/api";

beforeEach(() => {
  vi.clearAllMocks();
  setAccessToken(null);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

it.each([429, 500, 502, 503, 504])(
  "preserves SecureStore refresh on %s",
  async (status) => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json(
          { code: "API_UNAVAILABLE" },
          { status }
        )
      )
    );

    await expect(restoreSession()).rejects.toMatchObject({
      status,
    });

    expect(store.clear).not.toHaveBeenCalled();
  }
);

it.each([
  new TypeError("offline"),
  new DOMException("timeout", "TimeoutError"),
])(
  "preserves refresh on transport failure",
  async (error) => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(error)
    );

    await expect(restoreSession()).rejects.toMatchObject({
      code: "NETWORK_UNAVAILABLE",
    });

    expect(store.clear).not.toHaveBeenCalled();
  }
);

it(
  "removes only a definitely invalid refresh",
  async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json(
          { code: "INVALID_REFRESH_TOKEN" },
          { status: 401 }
        )
      )
    );

    expect(await restoreSession()).toBe(false);
    expect(store.clear).toHaveBeenCalledOnce();
  }
);

it(
  "keeps refresh on an unexpected 401 contract",
  async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json(
          { code: "PROXY_ERROR" },
          { status: 401 }
        )
      )
    );

    await expect(restoreSession()).rejects.toMatchObject({
      status: 401,
    });

    expect(store.clear).not.toHaveBeenCalled();
  }
);
