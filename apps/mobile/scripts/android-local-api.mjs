import { existsSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const origin = new URL(process.env.EXPO_PUBLIC_API_URL || "http://127.0.0.1:3000");
const deployed = ["staging", "production"].includes(process.env.EXPO_PUBLIC_APP_ENV);
if (deployed || !["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname)) {
  console.log("API remota configurada; encaminhamento USB desnecessário.");
  process.exit(0);
}
const executable = process.platform === "win32" ? "adb.exe" : "adb";
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
const candidate = sdk && path.join(sdk, "platform-tools", executable);
const adb = candidate && existsSync(candidate) ? candidate : executable;
function run(args) {
  const result = spawnSync(adb, args, { encoding: "utf8", timeout: 15000 });
  if (result.error || result.status !== 0) throw new Error("Não foi possível usar o ADB. Verifique o Android SDK e a autorização USB.");
  return result.stdout;
}
try {
  const devices = run(["devices"]).split(/\r?\n/).map(line => line.trim().split(/\s+/)).filter(([, state]) => state === "device");
  if (!devices.length) throw new Error("Conecte e autorize o celular por USB ou inicie o emulador, depois repita o comando.");
  const port = origin.port || (origin.protocol === "https:" ? "443" : "80");
  for (const [serial] of devices) run(["-s", serial, "reverse", `tcp:${port}`, `tcp:${port}`]);
  const response = await fetch(new URL("/api/v1/health/live", origin), { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error("A API local não respondeu corretamente. Inicie o backend antes de abrir o app.");
  console.log(`API local acessível; porta ${port} encaminhada para ${devices.length} dispositivo(s).`);
} catch (error) {
  console.error(error instanceof Error ? error.message : "Falha na conexão com a API local.");
  process.exitCode = 1;
}
