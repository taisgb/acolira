import { describe, expect, it } from "vitest";
import { accentForTheme, professionalSlugFromHostname } from "../../src/lib/professional-space";

describe("professional space host resolution", () => {
  it("resolves one safe professional subdomain", () => {
    expect(professionalSlugFromHostname("marina.acolira.com.br")).toBe("marina");
    expect(professionalSlugFromHostname("MARINA.ACOLIRA.COM.BR.")).toBe("marina");
    expect(professionalSlugFromHostname("ana-clinica.staging.acolira.test", "staging.acolira.test")).toBe("ana-clinica");
    expect(professionalSlugFromHostname("marina.acolira.test:3000", "acolira.test")).toBe("marina");
    expect(professionalSlugFromHostname("marina.localhost:5173", "localhost")).toBe("marina");
  });

  it("does not treat platform hosts, nested hosts or foreign domains as professional spaces", () => {
    for (const host of ["acolira.com.br", "www.acolira.com.br", "admin.acolira.com.br", "support.acolira.com.br", "login.acolira.com.br", "privacy.acolira.com.br", "staging.acolira.com.br", "a.b.acolira.com.br", "ma--rina.acolira.com.br", "marina-.acolira.com.br", "taísa.acolira.com.br", "marina.example.com"])
      expect(professionalSlugFromHostname(host), host).toBeNull();
  });

  it("maps only approved themes to bounded accents", () => {
    expect(accentForTheme("SAGE")).toBe("#365d4c");
    expect(accentForTheme("PLUM")).toBe("#70566d");
  });
});
