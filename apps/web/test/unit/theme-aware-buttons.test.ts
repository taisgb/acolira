import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(new URL(`../../src/${p}`, import.meta.url), "utf8").replace(/:global\(([^)]+)\)/g, "$1");
const rule = (css: string, selector: string) => {
  const i = css.indexOf(selector);
  expect(i, `seletor ausente: ${selector}`).toBeGreaterThanOrEqual(0);
  return css.slice(i, css.indexOf("}", i) + 1);
};
const HEX = /#[0-9a-f]{3,8}\b/i;

const migrated: Array<[string, string]> = [
  ["features/professional/patients/screens/PatientDetail.module.css", ".patient-profile-hero-action {"],
  ["features/professional/patients/screens/PatientDetail.module.css", ".patient-profile-hero-action:hover"],
  ["features/therapeutic-tools/components/ToolComponents.module.css", ".activity-body-region[aria-pressed=true]"],
  ["features/professional/patients/screens/ProfessionalPatientsPage.module.css", ".professional-patients-invite {"],
  ["features/professional/patients/screens/ProfessionalPatientsPage.module.css", ".professional-patients-invite:hover"],
  ["features/professional/patients/screens/ProfessionalPatientsPage.module.css", ".professional-patients-pagination [aria-current]"],
  ["features/goals/components/CareGoalEditor.module.css", '.goal-editor-frequency-options button[aria-pressed="true"]'],
  ["features/goals/components/GoalDailyCheckin.module.css", ".dayDone {"],
  ["features/professional/tools/components/PatientToolChooser.module.css", ".patient-tool-chooser-filters button.is-selected"],
];

describe("botões temáticos seguem --primary", () => {
  it.each(migrated)("%s %s sem background hex fixo", (file, sel) => {
    const r = rule(read(file), sel);
    const bg = /background:\s*([^;}]+)/.exec(r)![1]!;
    expect(bg).not.toMatch(HEX);
    expect(bg).toMatch(/var\(--primary\)|var\(--ds-accent-pressed\)|var\(--ci-accent\)/);
    if (/\bcolor:/.test(r.replace(/background-color/g, ""))) expect(r).toContain("var(--ds-text-on-action)");
  });
  it("fallbacks literais de --primary removidos nos arquivos de metas", () => {
    for (const f of [
      "features/goals/components/CareGoalEditor.module.css", "features/goals/screens/CareGoals.module.css",
      "styles/35-patient-goals-experience.css", "features/goals/components/GoalDailyCheckin.module.css",
      "features/professional/goals/components/ProfessionalGoalsDashboard.module.css",
    ]) expect(read(f), f).not.toMatch(/var\(--primary,\s*(var\(--cg-accent,\s*)?#365d4c/i);
  });
});

describe("regras preservadas", () => {
  it("página pública do espaço mantém #536c5c", () => {
    const css = read("styles/06-professional-space.css");
    expect(rule(css, ".professional-public-primary {")).toContain("#536c5c");
  });
  it("ação pública segue o tema só sob o marcador de personalização", () => {
    const css = read("styles/06-professional-space.css");
    const scoped = rule(css, '[data-accent="personalized"] .professional-public-primary {');
    expect(scoped).toContain("var(--primary)");
    expect(scoped).toContain("var(--ds-text-on-action)");
    expect(rule(css, '[data-accent="personalized"] .professional-public-primary:hover')).toContain("var(--ds-accent-pressed)");
    expect(rule(css, ".professional-public-primary:hover")).toContain("#496151");
  });
  it("button-destructive mantém cor de perigo #8a3e34", () => {
    expect(rule(read("shared/hooks/useConfirmDialog.module.css"), ".button-destructive {")).toContain("#8a3e34");
  });
});
