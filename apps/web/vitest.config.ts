import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
export default defineConfig({
  // Pure mobile logic is also tested here without requiring the native Expo runtime.
  tsconfig: fileURLToPath(new URL("./tsconfig.json", import.meta.url)),
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: { include: ["test/unit/**/*.test.{ts,mjs}"] },
});
