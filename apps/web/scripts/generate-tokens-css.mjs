/** Gera src/styles/tokens.generated.css a partir de @acolira/design-tokens. Uso: pnpm --filter @acolira/web tokens */
import { register } from "node:module";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

register("./ts-resolve-hook.mjs", import.meta.url);
const { buildTokensCss } = await import("./tokens-css.ts");

const target = fileURLToPath(new URL("../src/styles/tokens.generated.css", import.meta.url));
writeFileSync(target, buildTokensCss());
console.log(`Gerado ${target}`);
