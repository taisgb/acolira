import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { useMediaQuery, useSidebarCollapsed } from "../../src/shared/hooks/useSidebarCollapsed";

const read = (file: string) => readFileSync(new URL(`../../src/${file}`, import.meta.url), "utf8");
const css = read("app/_components/Shell.module.css");

describe("curved sidebar visual contracts from caee4cd", () => {
  it("uses existing surface/accent tokens without introducing a palette or theme", () => {
    expect(css).toMatch(/--sidebar-active-bg:\s*var\(--cream\)/);
    expect(css).toContain("color: var(--action-text, var(--primary))");
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|!important|url\(/i);
    expect(css).not.toContain("data-theme");
  });
  it("scopes the curved treatment and tablet width to desktop non-admin shells", () => {
    expect(css).toContain('.layout[data-sidebar="collapsed"]');
    expect(css).toContain("@media (min-width: 821px) and (max-width: 1100px)");
    expect(css).toContain("@container acolira-sidebar (max-width: 120px)");
    expect(read("app/globals.css")).not.toContain("37-curved-sidebar.css");
    expect(read("app/globals.css")).not.toContain("38-appearance-dark.css");
  });
  it("keeps accessible labels and handles reduced motion and forced colors", () => {
    expect(css).toContain("clip-path: inset(50%)");
    expect(css).toContain("@media (forced-colors: active)");
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
    expect(css).toMatch(/aria-current="page"\]::before[\s\S]*box-shadow/);
    expect(css).toMatch(/aria-current="page"\]::after[\s\S]*box-shadow/);
  });
});

it("renders safely on the server without accessing browser storage or matchMedia", () => {
  function Probe() {
    const [collapsed] = useSidebarCollapsed("synthetic-user");
    const desktop = useMediaQuery("(min-width: 821px)");
    return createElement("output", null, `${collapsed}:${desktop}`);
  }
  expect(renderToString(createElement(Probe))).toBe("<output>false:false</output>");
});
