
import { expect, it, vi } from "vitest";

// Impede o carregamento do código Flow do React Native
// durante os testes executados no ambiente web.
vi.mock("react-native", () => ({
  Platform: {
    OS: "android",
    select: (options: Record<string, unknown>) =>
      options.android ?? options.default,
  },
}));

import { invitationTokenFromUrl } from "../../../mobile/src/lib/links";
import { mobileEnvironment } from "../../../mobile/src/lib/environment";

const token = "a".repeat(43);

it.each([
  `https://${mobileEnvironment.linkHost}/accept-invitation#token=${token}`,
  `acolira://invite?token=${token}`,
  `acolira:/invite#token=${token}`,
])("accepts supported invitation URL %s", (url) => {
  expect(invitationTokenFromUrl(url)).toBe(token);
});

it.each([
  `https://evil.example/accept-invitation#token=${token}`,
  `http://${mobileEnvironment.linkHost}/accept-invitation#token=${token}`,
  `https://${mobileEnvironment.linkHost}:8443/accept-invitation#token=${token}`,
  `https://user@${mobileEnvironment.linkHost}/accept-invitation#token=${token}`,
  `acolira://evil/invite#token=${token}`,
  `acolira://invite/other#token=${token}`,
  `acolira://user@invite#token=${token}`,
  `acolira://invite#token=short`,
  `https://${mobileEnvironment.linkHost}/other#token=${token}`,
  null,
  "not a URL",
])("rejects unrelated or malformed URL %s", (url) => {
  expect(invitationTokenFromUrl(url)).toBeNull();
});
