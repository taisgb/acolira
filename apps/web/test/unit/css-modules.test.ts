import { expect, it } from "vitest";
import { withStyles } from "../../src/shared/lib/css-modules";

it("retains shared classes and adds only the component's local bindings", () => {
  expect(withStyles({ panel: "Panel_panel__test", selected: "Panel_selected__test" }, "card panel selected"))
    .toBe("card panel Panel_panel__test selected Panel_selected__test");
});

it("handles dynamic states and composed className slots without duplicate bindings", () => {
  const styles = { "is-pending": "pending__test" };
  expect(withStyles(styles, `row is-${"pending"} pending__test`)).toBe("row is-pending pending__test");
  expect(withStyles(styles, "row is-accepted")).toBe("row is-accepted");
});

it("does not treat inherited object properties as local CSS classes", () => {
  expect(withStyles({}, "constructor toString row")).toBe("constructor toString row");
});

it.each([null, undefined, ""])("keeps an empty optional slot harmless: %s", value => {
  expect(withStyles({}, value)).toBe(value ?? undefined);
});
