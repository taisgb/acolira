/**
 * Add local CSS Module classes while retaining explicit compatibility markers.
 * Legacy theme selectors and external component slots can keep using the marker;
 * the declaration itself has one owner in the colocated module.
 */
export function withStyles(styles: Readonly<Record<string, string>>, className: string | null | undefined): string | undefined {
  if (!className) return className ?? undefined;
  return [...new Set(className.split(/\s+/).filter(Boolean).flatMap(name => {
    const local = Object.hasOwn(styles, name) ? styles[name] : undefined;
    return typeof local === "string" && local !== name ? [name, local] : [name];
  }))].join(" ");
}
