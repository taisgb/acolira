import { expect, it } from "vitest";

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

import { emailChangeTokenFromUrl } from "../../../mobile/src/lib/links";

it("accepts the email change link only as verified https with fragment token", () => {
  expect(emailChangeTokenFromUrl(`https://${mobileEnvironment.linkHost}/confirm-email-change#token=${token}`)).toBe(token);
  for (const url of [
    `acolira://confirm-email-change#token=${token}`,
    `http://${mobileEnvironment.linkHost}/confirm-email-change#token=${token}`,
    `https://${mobileEnvironment.linkHost}/confirm-email-change?token=${token}`,
    `https://${mobileEnvironment.linkHost}/confirm-email-change/x#token=${token}`,
    `https://${mobileEnvironment.linkHost}:8443/confirm-email-change#token=${token}`,
    `https://evil.example/confirm-email-change#token=${token}`,
  ]) expect(emailChangeTokenFromUrl(url)).toBeNull();
});
