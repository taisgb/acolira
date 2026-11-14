import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, mkdirSync, realpathSync, lstatSync } from "node:fs";
import path from "node:path";

const hash = bytes => createHash("sha256").update(bytes).digest("hex");

export function resolveAsset(root, relative) {
  if (typeof relative !== "string" || !relative || path.isAbsolute(relative) || relative.split(/[\\/]/).includes("..")) throw new Error(`Invalid asset path: ${relative}`);
  const canonicalRoot = realpathSync(root), absolute = path.resolve(canonicalRoot, relative);
  const inside = value => {
    const relative = path.relative(canonicalRoot, value);
    return relative !== "" && !path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(`..${path.sep}`);
  };
  if (!inside(absolute)) throw new Error("Asset escapes workspace");
  let parent = path.dirname(absolute);
  while (!existsSync(parent)) parent = path.dirname(parent);
  const realParent = realpathSync(parent);
  if (path.relative(canonicalRoot, realParent) !== "" && !inside(realParent)) throw new Error("Asset parent escapes workspace");
  if (existsSync(absolute) && !inside(realpathSync(absolute))) throw new Error("Asset symlink escapes workspace");
  // Managed assets must have direct paths, including their existing parents.
  // Reject internal/dangling symlinks too; containment alone does not prevent aliases.
  for (let cursor = absolute; cursor !== canonicalRoot; cursor = path.dirname(cursor)) {
    try {
      if (lstatSync(cursor).isSymbolicLink()) throw new Error(`Asset symlinks are not allowed: ${relative}`);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  return absolute;
}

/** Validate every source and target before a requested synchronization writes anything. */
export function validateAssets(root, manifest, { write = false } = {}) {
  if (manifest.version !== 1 || !Array.isArray(manifest.assets)) throw new Error("Unsupported asset manifest");
  const occupied = new Set(), physicalFiles = new Set(), ids = new Set(), copies = [];
  const claim = relative => {
    const absolute = resolveAsset(root, relative), key = process.platform === "win32" ? absolute.toLowerCase() : absolute;
    const metadata = existsSync(absolute) ? lstatSync(absolute, { bigint: true }) : null;
    if (metadata && !metadata.isFile()) throw new Error(`Asset must be a regular file: ${relative}`);
    // Unlisted aliases can live outside the manifest or workspace too.
    if (metadata && metadata.nlink > 1n) throw new Error(`Asset hardlinks are not allowed: ${relative}`);
    const identity = metadata ? `${metadata.dev}:${metadata.ino}` : null;
    if (occupied.has(key) || identity && physicalFiles.has(identity)) throw new Error(`Duplicate asset destination/source (physical alias): ${relative}`);
    occupied.add(key);
    if (identity) physicalFiles.add(identity);
    return absolute;
  };
  for (const asset of manifest.assets) {
    if (!asset.id || ids.has(asset.id)) throw new Error("Duplicate or missing asset ID");
    ids.add(asset.id);
    const source = readFileSync(claim(asset.source));
    const normalized = asset.format === "svg" && asset.sha256Lf
      ? Buffer.from(source.toString("utf8").replace(/\r\n/g, "\n")) : null;
    const valid = normalized
      ? hash(normalized) === asset.sha256Lf && normalized.byteLength === asset.bytesLf
      : hash(source) === asset.sha256 && source.byteLength === asset.bytes;
    if (!valid) throw new Error(`Canonical source changed without manifest review: ${asset.source}`);
    if (!Array.isArray(asset.derivatives)) throw new Error("Missing derivatives list");
    for (const derivative of asset.derivatives) {
      const destination = claim(derivative.path);
      const matches = existsSync(destination) && hash(readFileSync(destination)) === asset.sha256;
      if (!matches && !write) throw new Error(`Derivative drift: ${derivative.path}; review the source, then use --write explicitly`);
      copies.push({ destination, source, matches });
    }
  }
  if (write) for (const { destination, source, matches } of copies) if (!matches) {
    mkdirSync(path.dirname(destination), { recursive: true });
    writeFileSync(destination, source);
  }
  return { sources: manifest.assets.length, derivatives: copies.length };
}
