import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../..");
const openapi = JSON.parse(readFileSync(resolve(root, "apps/api/openapi/openapi.json"), "utf8"));
const required = [
  ["post", "/api/v1/auth/register"],
  ["post", "/api/v1/auth/login"],
  ["post", "/api/v1/auth/refresh"],
  ["post", "/api/v1/auth/logout"],
  ["post", "/api/v1/auth/logout-all"],
  ["post", "/api/v1/auth/password-recovery/request"],
  ["get", "/api/v1/me"],
  ["get", "/api/v1/emotions"],
  ["get", "/api/v1/emotions/history"],
  ["post", "/api/v1/emotional-records"],
  ["get", "/api/v1/emotional-records"],
  ["get", "/api/v1/relationships"],
  ["post", "/api/v1/session-items"],
  ["get", "/api/v1/session-items"],
  ["get", "/api/v1/session-items/capabilities"],
  ["get", "/api/v1/tools/self-guided"],
  ["get", "/api/v1/therapeutic-tools"],
  ["get", "/api/v1/me/tool-assignments"],
  ["post", "/api/v1/tool-sessions"],
  ["get", "/api/v1/tool-sessions/{id}"],
  ["patch", "/api/v1/tool-sessions/{id}"],
  ["post", "/api/v1/tool-sessions/{id}/complete"],
  ["get", "/api/v1/me/tool-sessions"],
  ["put", "/api/v1/tool-sessions/{id}/feedback"],
  ["get", "/api/v1/me/tool-artifacts"],
  ["post", "/api/v1/tool-artifacts/{id}/archive"],
  ["get", "/api/v1/emotional-records/{id}"],
  ["patch", "/api/v1/emotional-records/{id}"],
  ["delete", "/api/v1/emotional-records/{id}"],
  ["post", "/api/v1/invitations/resolve"],
  ["post", "/api/v1/invitations/redeem"],
  ["post", "/api/v1/auth/register-invitation"],
  ["post", "/api/v1/admin/beta/invitations"],
  ["get", "/api/v1/consents"],
  ["put", "/api/v1/relationships/{id}/history-consent"],
  ["delete", "/api/v1/relationships/{id}/history-consent"],
  ["post", "/api/v1/relationships/{id}/end"],
  ["post", "/api/v1/session-items/audio"],
  ["get", "/api/v1/session-items/{id}"],
  ["patch", "/api/v1/session-items/{id}"],
  ["delete", "/api/v1/session-items/{id}"],
  ["post", "/api/v1/session-items/{id}/audio-url"],
  ["get", "/api/v1/session-items/{id}/audio"],
  ["get", "/api/v1/psychologist/patients/{patientId}/session-items/{id}/audio"],
  ["get", "/api/v1/psychologist/patients"],
  ["get", "/api/v1/psychologist/patients/{patientId}/emotional-records"],
  ["get", "/api/v1/psychologist/patients/{patientId}/analytics/summary"],
  ["get", "/api/v1/psychologist/patients/{patientId}/analytics/advanced"],
  ["get", "/api/v1/psychologist/patients/{patientId}/tool-assignments"],
  ["get", "/api/v1/psychologist/patients/{patientId}/tool-sessions"],
  ["get", "/api/v1/psychologist/patients/{patientId}/tool-artifacts"],
  ["patch", "/api/v1/tool-assignments/{id}"],
  ["get", "/api/v1/subscriptions/me"],
  ["get", "/api/v1/subscriptions/me/entitlements"],
  ["post", "/api/v1/invitations"],
  ["get", "/api/v1/invitations"],
  ["delete", "/api/v1/invitations/{id}"],
  ["get", "/api/v1/me/push-device"],
  ["get", "/api/v1/me/notification-preferences"],
  ["put", "/api/v1/me/notification-preferences"],
  ["get", "/api/v1/me/notifications"],
  ["patch", "/api/v1/me/notifications/{id}/read"],
  ["put", "/api/v1/me/push-device"],
  ["delete", "/api/v1/me/push-device"],
  ["put", "/api/v1/me/time-zone"],
  ["delete", "/api/v1/me/time-zone"],
  ["post", "/api/v1/me/email-change/request"],
  ["post", "/api/v1/me/email-change/confirm"],
];
const missing = required.filter(([method, path]) => !openapi.paths?.[path]?.[method]);
if (missing.length) {
  console.error("Contratos mobile ausentes:");
  for (const [method, path] of missing) console.error(`- ${method.toUpperCase()} ${path}`);
  process.exit(1);
}
console.log(`mobile_contracts=${required.length} missing=0 openapi=${openapi.info?.version ?? "unknown"}`);
