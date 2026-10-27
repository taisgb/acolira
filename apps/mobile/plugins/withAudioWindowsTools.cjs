const { withProjectBuildGradle } = require("expo/config-plugins");
const fs = require("node:fs");
const path = require("node:path");
const block = fs.readFileSync(path.join(__dirname, "audio-windows-tools.gradle"), "utf8");
function applyAudioWindowsTools(source) {
  const existing = /\/\/ @generated begin acolira-audio-windows-tools[\s\S]*?\/\/ @generated end acolira-audio-windows-tools\r?\n?/g;
  const eol = source.includes("\r\n") ? "\r\n" : "\n";
  return source.replace(existing, "").trimEnd() + eol + eol + block.replace(/\r?\n/g, eol);
}
module.exports = (config) => withProjectBuildGradle(config, (mod) => {
  if (mod.modResults.language !== "groovy") throw new Error("Audio Windows tools require a Groovy project build.gradle");
  mod.modResults.contents = applyAudioWindowsTools(mod.modResults.contents);
  return mod;
});
module.exports.applyAudioWindowsTools = applyAudioWindowsTools;
