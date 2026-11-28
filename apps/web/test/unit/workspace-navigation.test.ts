import { expect, it } from "vitest";
import { workspaceNavigation } from "../../src/app/_components/workspace-navigation";

it("preserves patient and professional destinations and all temporary Admin sections", () => {
  expect(workspaceNavigation(true, "/app").nav.map(([href]) => href))
    .toEqual(["/app", "/app/pacientes", "/app/convites", "/app/biblioteca", "/app/espaco", "/app/assinatura"]);
  const patient = workspaceNavigation(false, "/app");
  expect(patient.nav.map(([href]) => href)).toEqual(["/app", "/app/historico", "/app/sessao", "/app/metas", "/app/ferramentas"]);
  expect(patient.patientMobileNav.map(([href]) => href)).toEqual([...patient.nav.map(([href]) => href), "/app/conta"]);
  expect(patient.adminNavSections.flatMap(section => section.items.map(([href]) => href)))
    .toEqual(["/admin", "/admin/users", "/admin/relationships", "/admin/invitations", "/admin/feedback", "/admin/subscriptions", "/admin/financeiro", "/admin/plans", "/admin/operacao", "/admin/audit"]);
});

it("matches nested destinations without prefix collisions or marking every route as Home", () => {
  const nested = workspaceNavigation(true, "/app/pacientes/example");
  expect(nested.isActive("/app/pacientes")).toBe(true);
  expect(nested.isActive("/app")).toBe(false);
  expect(workspaceNavigation(true, "/app/pacientes-outro").isActive("/app/pacientes")).toBe(false);
  expect(workspaceNavigation(false, "/app/registro").isPatientMobileActive("/app")).toBe(true);
  expect(workspaceNavigation(false, "/app/registro").isActive("/app")).toBe(false);
});
