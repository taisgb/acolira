
import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  // Pure mobile logic is tested without the native Expo runtime.
  tsconfig: fileURLToPath(
    new URL("./tsconfig.json", import.meta.url)
  ),

  resolve: {
    alias: {
      "@": fileURLToPath(
        new URL("./src", import.meta.url)
      ),

      // Isolate the native Expo configuration in web unit tests.
      "expo-constants": fileURLToPath(
        new URL("./test/mocks/expo-constants.ts", import.meta.url)
      ),
    },
  },

  test: {
    include: ["test/unit/**/*.test.{ts,mjs}"],
  },
});
