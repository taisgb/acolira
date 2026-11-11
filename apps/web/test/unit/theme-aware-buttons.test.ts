import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(new URL(`../../src/${p}`, import.meta.url), "utf8");
const rule = (css: string, selector: string) => {
  const i = css.indexOf(selector);
  expect(i, `seletor ausente: ${selector}`).toBeGreaterThanOrEqual(0);
  return css.slice(i, css.indexOf("}", i) + 1);
};
const HEX = /#[0-9a-f]{3,8}\b/i;

const migrated: Array<[string, string]> = [
  ["styles/21-professional-patient-profile.css", ".patient-profile-hero-action {"],
  ["styles/21-professional-patient-profile.css", ".patient-profile-hero-action:hover"],
  ["styles/17-analytics-activity-preview.css", ".activity-body-region[aria-pressed=true]"],
  ["styles/12-professional-patients.css", ".professional-patients-invite {"],
  ["styles/12-professional-patients.css", ".professional-patients-invite:hover"],
  ["styles/12-professional-patients.css", ".professional-patients-pagination [aria-current]"],
  ["styles/31-care-goal-checkin.css", '.goal-editor-frequency-options button[aria-pressed="true"]'],
  ["styles/31-care-goal-checkin.css", '.goal-checkin-progress span[data-state="done"]'],
  ["styles/25-patient-tool-chooser.css", ".patient-tool-chooser-filters button.is-selected"],
];

describe("botões temáticos seguem --primary", () => {
  it.each(migrated)("%s %s sem background hex fixo", (file, sel) => {
    const r = rule(read(file), sel);
    const bg = /background:\s*([^;}]+)/.exec(r)![1]!;
    expect(bg).not.toMatch(HEX);
    expect(bg).toMatch(/var\(--primary\)|var\(--ds-accent-pressed\)/);
    if (/\bcolor:/.test(r.replace(/background-color/g, ""))) expect(r).toContain("var(--ds-text-on-action)");
  });
  it("fallbacks literais de --primary removidos nos arquivos de metas", () => {
    for (const f of [
      "styles/29-care-goal-editor.css", "styles/32-care-goals-quiet-clinical.css", "styles/33-care-goals-system.css",
      "styles/35-patient-goals-experience.css", "features/goals/components/goal-daily-checkin.module.css",
      "features/professional/goals/components/professional-goals-dashboard.module.css",
    ]) expect(read(f), f).not.toMatch(/var\(--primary,\s*(var\(--cg-accent,\s*)?#365d4c/i);
  });
});

describe("regras preservadas", () => {
  it("página pública do espaço mantém #536c5c", () => {
    const css = read("styles/06-professional-space.css");
    expect(rule(css, ".professional-public-primary {\n  background")).toContain("#536c5c");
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
    expect(rule(read("styles/09-feedback-library.css"), ".button-destructive {")).toContain("#8a3e34");
  });
});
