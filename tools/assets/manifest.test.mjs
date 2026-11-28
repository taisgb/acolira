import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, symlinkSync, linkSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { resolveAsset, validateAssets } from "./manifest.mjs";

function fixture(t) {
  const prefix = path.join(tmpdir(), "acolira-assets-");
  const root = mkdtempSync(prefix);
  t.after(() => {
    const resolved = path.resolve(root);
    assert.ok(resolved.startsWith(prefix) && path.dirname(resolved) === path.resolve(tmpdir()));
    rmSync(resolved, { recursive: true });
  });
  const bytes = Buffer.from("synthetic image fixture");
  writeFileSync(path.join(root, "source.png"), bytes);
  writeFileSync(path.join(root, "derived.png"), bytes);
  const asset = { id: "fixture", source: "source.png", bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex"), derivatives: [{ path: "derived.png" }] };
  return { root, asset, manifest: { version: 1, assets: [asset] } };
}
test("check verifies equivalent derivatives without changing bytes", t => {
  const { root, manifest } = fixture(t), before = readFileSync(path.join(root, "derived.png"));
  assert.deepEqual(validateAssets(root, manifest), { sources: 1, derivatives: 1 });
  assert.deepEqual(readFileSync(path.join(root, "derived.png")), before);
});
test("drift fails read-only; explicit synchronization repairs only the fixture", t => {
  const { root, manifest } = fixture(t);
  writeFileSync(path.join(root, "derived.png"), "drift");
  assert.throws(() => validateAssets(root, manifest), /Derivative drift/);
  assert.equal(readFileSync(path.join(root, "derived.png"), "utf8"), "drift");
  validateAssets(root, manifest, { write: true });
  assert.deepEqual(readFileSync(path.join(root, "derived.png")), readFileSync(path.join(root, "source.png")));
});
test("unreviewed source changes block even explicit writes", t => {
  const { root, manifest } = fixture(t);
  writeFileSync(path.join(root, "source.png"), "changed");
  assert.throws(() => validateAssets(root, manifest, { write: true }), /Canonical source changed/);
});
test("paths cannot escape the fixture or overwrite a canonical source", t => {
  const { root, asset, manifest } = fixture(t);
  for (const relative of ["../private.png", "nested/../../private.png", path.resolve(root, "outside.png"), ""]) assert.throws(() => resolveAsset(root, relative));
  asset.derivatives.push({ path: "source.png" });
  assert.throws(() => validateAssets(root, manifest, { write: true }), /Duplicate asset destination/);
});
test("all entries are validated before writing any derivative", t => {
  const { root, asset, manifest } = fixture(t);
  writeFileSync(path.join(root, "derived.png"), "unchanged drift");
  manifest.assets.push({ ...asset, id: "invalid", source: "../private.png" });
  assert.throws(() => validateAssets(root, manifest, { write: true }), /Invalid asset path/);
  assert.equal(readFileSync(path.join(root, "derived.png"), "utf8"), "unchanged drift");
});
test("symlink parents cannot redirect writes outside the workspace", t => {
  const { root } = fixture(t), outside = fixture(t).root;
  symlinkSync(outside, path.join(root, "external"), process.platform === "win32" ? "junction" : "dir");
  assert.throws(() => resolveAsset(root, "external/derived.png"), /escapes workspace/);
});
for (const write of [false, true]) {
  test(`internal symlink aliases cannot overwrite a canonical source (write=${write})`, t => {
    const { root, asset, manifest } = fixture(t);
    const original = readFileSync(path.join(root, asset.source));
    mkdirSync(path.join(root, "canonical"));
    writeFileSync(path.join(root, "canonical", "source.png"), original);
    asset.source = "canonical/source.png";
    symlinkSync(path.join(root, "canonical"), path.join(root, "alias"), process.platform === "win32" ? "junction" : "dir");
    const other = Buffer.from("another synthetic source");
    writeFileSync(path.join(root, "other.png"), other);
    manifest.assets.push({ id: "other", source: "other.png", bytes: other.length, sha256: createHash("sha256").update(other).digest("hex"), derivatives: [{ path: "alias/source.png" }] });
    assert.throws(() => validateAssets(root, manifest, { write }), /symlink/i);
    assert.deepEqual(readFileSync(path.join(root, asset.source)), original);
  });
}
test("hardlink aliases fail before any queued derivative is written", t => {
  const { root, asset, manifest } = fixture(t);
  const original = readFileSync(path.join(root, asset.source));
  linkSync(path.join(root, asset.source), path.join(root, "alias.png"));
  writeFileSync(path.join(root, "derived.png"), "pending repair");
  const other = Buffer.from("another synthetic source");
  writeFileSync(path.join(root, "other.png"), other);
  manifest.assets.push({ id: "other", source: "other.png", bytes: other.length, sha256: createHash("sha256").update(other).digest("hex"), derivatives: [{ path: "alias.png" }] });
  assert.throws(() => validateAssets(root, manifest, { write: true }), /Asset hardlinks are not allowed/);
  assert.deepEqual(readFileSync(path.join(root, asset.source)), original);
  assert.equal(readFileSync(path.join(root, "derived.png"), "utf8"), "pending repair");
});
test("a derivative hardlinked to an unmanaged outside file is rejected", t => {
  const { root, manifest } = fixture(t), outside = fixture(t).root;
  rmSync(path.join(root, "derived.png"));
  linkSync(path.join(outside, "source.png"), path.join(root, "derived.png"));
  writeFileSync(path.join(outside, "source.png"), "unmanaged source");
  assert.throws(() => validateAssets(root, manifest, { write: true }), /Asset hardlinks are not allowed/);
  assert.equal(readFileSync(path.join(outside, "source.png"), "utf8"), "unmanaged source");
});
test("SVG line ending portability is explicit and never hides content changes", t => {
  const { root, asset, manifest } = fixture(t);
  const content = "<svg>\n</svg>\n";
  asset.format = "svg";
  asset.derivatives = [];
  asset.sha256Lf = createHash("sha256").update(content).digest("hex");
  asset.bytesLf = Buffer.byteLength(content);
  for (const source of [content, content.replaceAll("\n", "\r\n")]) {
    writeFileSync(path.join(root, asset.source), source);
    assert.deepEqual(validateAssets(root, manifest), { sources: 1, derivatives: 0 });
  }
  writeFileSync(path.join(root, asset.source), "<svg>changed</svg>");
  assert.throws(() => validateAssets(root, manifest), /Canonical source changed/);
});
