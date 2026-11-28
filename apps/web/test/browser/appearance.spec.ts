import { expect, test } from "@playwright/test";
import { fixture } from "./fixtures/workspace";

const id = "0199ac11-1000-7000-8000-000000000001";
const storageKey = (baseURL: string, userId = id) => `acolira:appearance:${new URL(baseURL).host}:${encodeURIComponent(userId)}`;

test.beforeEach(async ({ context, baseURL }) => {
  expect(process.env.PLAYWRIGHT_BASE_URL).toBeTruthy();
  expect(new URL(baseURL!).hostname).toBe("127.0.0.1");
  await context.route("**/api/**", route => route.abort());
});

for (const role of ["PATIENT", "PSYCHOLOGIST"] as const) {
  for (const width of [390, 1440]) {
    test(`${role} ${width}: document appearance persists through navigation`, async ({ page, baseURL }) => {
      const key = storageKey(baseURL!);
      await fixture(page, role);
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/app");
      await expect(page.getByRole("button", { name: "Ativar modo escuro" }).filter({ visible: true })).toHaveCount(1);
      await page.getByRole("button", { name: "Ativar modo escuro" }).filter({ visible: true }).first().click();
      await expect(page.locator("html")).toHaveAttribute("data-appearance", "dark");
      await expect(page.locator("body")).toHaveCSS("background-color", "rgb(21, 23, 26)");
      if (role === "PATIENT" && width === 390) {
        const paint = await page.getByRole("navigation", { name: "Navegação do paciente" }).evaluate(node => {
          const canvas = document.createElement("canvas");
          canvas.width = canvas.height = 1;
          const context = canvas.getContext("2d")!;
          context.fillStyle = getComputedStyle(node).backgroundColor;
          context.fillRect(0, 0, 1, 1);
          return Array.from(context.getImageData(0, 0, 1, 1).data);
        });
        expect(paint[3]).toBeGreaterThan(240);
        expect(paint.slice(0, 3).every(channel => channel < 70)).toBe(true);
      }
      await page.goto("/app/conta");
      await expect(page.locator("html")).toHaveAttribute("data-appearance", "dark");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.locator(".card").first()).toHaveCSS("background-color", "rgb(35, 38, 43)");
      await expect(page.locator("input").first()).toHaveCSS("background-color", "rgb(35, 38, 43)");
      expect(await page.evaluate(k => localStorage.getItem(k), key)).toBe("dark");
      await page.reload();
      await expect(page.locator("html")).toHaveAttribute("data-appearance", "dark");
      await page.getByRole("button", { name: "Ativar modo claro" }).filter({ visible: true }).first().click();
      await expect(page.locator("html")).toHaveAttribute("data-appearance", "light");
      await expect(page.locator("body")).toHaveCSS("background-color", "rgb(247, 248, 245)");
      expect(await page.evaluate(k => localStorage.getItem(k), key)).toBe("light");
    });
  }
}

test("Admin retains its existing light layout despite a stored clinical appearance", async ({ page, baseURL }) => {
  await fixture(page, "ADMIN");
  await page.addInitScript(k => localStorage.setItem(k, "dark"), storageKey(baseURL!));
  await page.goto("/admin");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-appearance", "light");
  await expect(page.getByRole("button", { name: "Ativar modo escuro" })).toHaveCount(0);
});

for (const role of ["PATIENT", "PSYCHOLOGIST"] as const) {
  test(`${role}: destructive action has readable contrast in light, dark and hover states`, async ({ page }) => {
    await fixture(page, role);
    await page.goto("/app/conta");
    await page.getByRole("button", { name: /Desativar conta/ }).click();
    const button = page.getByRole("button", { name: "Desativar acesso", exact: true });
    await expect(button).toBeVisible();
    const contrast = () => button.evaluate(element => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1;
      const context = canvas.getContext("2d")!;
      const ancestors: Element[] = [];
      for (let node: Element | null = element; node; node = node.parentElement) ancestors.unshift(node);
      // Composite the actual solid backgrounds, including translucent hover colors.
      context.fillStyle = "white";
      context.fillRect(0, 0, 1, 1);
      for (const ancestor of ancestors) {
        context.fillStyle = getComputedStyle(ancestor).backgroundColor;
        context.fillRect(0, 0, 1, 1);
      }
      const background = Array.from(context.getImageData(0, 0, 1, 1).data).slice(0, 3);
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = getComputedStyle(element).color;
      context.fillRect(0, 0, 1, 1);
      const text = context.getImageData(0, 0, 1, 1).data;
      const foreground = background.map((channel, index) => text[index] * text[3] / 255 + channel * (1 - text[3] / 255));
      const luminance = (channels: number[]) => channels.map(channel => {
        const value = channel / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      }).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
      const a = luminance(background), b = luminance(foreground);
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    });
    for (const mode of ["light", "dark"] as const) {
      if (mode === "dark") await page.getByRole("button", { name: "Ativar modo escuro" }).filter({ visible: true }).first().click();
      await page.mouse.move(0, 0);
      expect(await contrast(), `${role} ${mode}`).toBeGreaterThanOrEqual(4.5);
      await button.hover();
      await button.evaluate(async element => {
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
        await Promise.all(element.getAnimations().map(animation => animation.finished.catch(() => {})));
      });
      expect(await contrast(), `${role} ${mode} hover`).toBeGreaterThanOrEqual(4.5);
    }
  });
}

for (const role of ["PATIENT", "PSYCHOLOGIST"] as const) for (const hex of ["#FEF1D6", "#123ABC"]) {
  test(`${role}: exact brand ${hex} stays readable in both appearances`, async ({ page }) => {
    await fixture(page, role);
    const space = { professionalName: "Pessoa de teste", spaceName: "Espaço de teste", accentTheme: "SAGE", accentHex: hex, customColorEnabled: true, enabled: true, active: true, logoAvailable: false };
    await page.route("**/api/backend/me/professional-space", route => route.fulfill({ json: space }));
    await page.route("**/api/backend/patient/professional-space", route => route.fulfill({ json: space }));
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/app");
    const shell = page.locator(".app-layout"), sidebar = page.locator("#app-sidebar");
    await expect(shell).toHaveAttribute("data-accent", "personalized");
    const rgb = `rgb(${parseInt(hex.slice(1, 3), 16)}, ${parseInt(hex.slice(3, 5), 16)}, ${parseInt(hex.slice(5, 7), 16)})`;
    for (const mode of ["light", "dark"] as const) {
      if (mode === "dark") await page.getByRole("button", { name: "Ativar modo escuro" }).filter({ visible: true }).first().click();
      await expect(sidebar).toHaveCSS("background-color", rgb);
      expect(await shell.evaluate(node => getComputedStyle(node).getPropertyValue("--ds-brand").trim())).toBe(hex);
      await expect(sidebar.getByRole("navigation").getByRole("link").nth(1)).toHaveCSS("color", hex === "#FEF1D6" ? "rgb(0, 0, 0)" : "rgb(255, 255, 255)");
    }
  });
}

test("another account's preference cannot change this account's appearance", async ({ page, baseURL }) => {
  await fixture(page, "PATIENT");
  await page.addInitScript(k => localStorage.setItem(k, "dark"), storageKey(baseURL!, "another-account"));
  await page.goto("/app");
  await expect(page.locator("html")).toHaveAttribute("data-appearance", "light");
});

test("blocked storage still allows appearance changes in memory", async ({ page }) => {
  await fixture(page, "PATIENT");
  await page.addInitScript(() => {
    Storage.prototype.getItem = () => { throw new Error("Storage denied"); };
    Storage.prototype.setItem = () => { throw new Error("Storage denied"); };
  });
  await page.goto("/app");
  await page.getByRole("button", { name: "Ativar modo escuro" }).filter({ visible: true }).first().click();
  await expect(page.locator("html")).toHaveAttribute("data-appearance", "dark");
});

test("feedback dialog inherits appearance, locks scroll and restores focus", async ({ page }) => {
  await fixture(page, "PATIENT");
  await page.goto("/app/conta");
  await page.getByRole("button", { name: "Ativar modo escuro" }).filter({ visible: true }).first().click();
  const trigger = page.getByRole("button", { name: "Enviar feedback do beta" });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "Conte como foi sua experiência" });
  await expect(dialog.getByRole("textbox")).toBeFocused();
  await expect(dialog).toHaveCSS("background-color", "rgb(35, 38, 43)");
  await expect(page.locator("body")).toHaveCSS("overflow", "hidden");
  await dialog.getByRole("button", { name: "Cancelar", exact: true }).focus();
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Fechar feedback" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(dialog.getByRole("button", { name: "Cancelar", exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(page.locator("body")).not.toHaveCSS("overflow", "hidden");
  await trigger.click();
  await expect(dialog.getByRole("textbox")).toBeFocused();
  await dialog.getByRole("button", { name: "Cancelar", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(page.locator("body")).not.toHaveCSS("overflow", "hidden");
});
