
import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  // Pure mobile logic is tested without the native Expo runtime.
  tsconfig: fileURLToPath(
    new URL("./tsconfig.json", import.meta.url)
  ),

  // Global do runtime React Native usado em mobile/src/lib/api.ts.
  define: {
    __DEV__: false,
  },

  resolve: {
    alias: {
      "@": fileURLToPath(
        new URL("./src", import.meta.url)
      ),

      // apps/mobile resolve seu proprio react-native (codigo Flow, nao
      // parseavel pelo Vite); o alias cobre tambem imports vindos de la.
      "react-native": fileURLToPath(
        new URL("./test/mocks/react-native.ts", import.meta.url)
      ),

      // Idem para expo-device, importado por mobile/src/lib/environment.ts.
      "expo-device": fileURLToPath(
        new URL("./test/mocks/expo-device.ts", import.meta.url)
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
