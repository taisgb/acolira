/** Default is read-only; no API, database, dotenv or private media. */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { validateAssets } from "./manifest.mjs";
const flags = process.argv.slice(2);
if (flags.some(flag => !["--check", "--write"].includes(flag)) || flags.includes("--check") && flags.includes("--write")) throw new Error("Use --check (default) or --write exclusively");
const root = fileURLToPath(new URL("../../", import.meta.url));
const manifest = JSON.parse(readFileSync(new URL("../../assets/manifest.json", import.meta.url), "utf8"));
const write = flags.includes("--write");
const result = validateAssets(root, manifest, { write });
console.log(result.sources + " canonical sources and " + result.derivatives + " byte-identical derivatives verified" + (write ? " / synchronized" : " (read-only)") + ".");
