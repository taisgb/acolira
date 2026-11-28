import { defineConfig, globalIgnores } from "eslint/config";
import js from "@eslint/js";
import ts from "typescript-eslint";
import next from "@next/eslint-plugin-next";
import hooks from "eslint-plugin-react-hooks";
import a11y from "eslint-plugin-jsx-a11y";
import globals from "globals";

const legacyImports = {
  group: ["@/components", "@/components/**"],
  message: "Import the canonical feature or shared module, not a compatibility export.",
};

export default defineConfig([
  js.configs.recommended,
  ...ts.configs.recommended,
  {
    languageOptions:{globals:{...globals.browser,...globals.node},parserOptions:{tsconfigRootDir:import.meta.dirname}},
    plugins:{'@next/next':next,'react-hooks':hooks,'jsx-a11y':a11y},
    rules:{...next.configs.recommended.rules,...next.configs['core-web-vitals'].rules,...hooks.configs.recommended.rules,...a11y.configs.recommended.rules,
      // Áudios pertencem ao paciente; não há transcrição automática nesta entrega.
      'jsx-a11y/media-has-caption':'off',
    },
  },
  {
    files: ["src/features/**/*.{ts,tsx}", "src/app/**/*.{ts,tsx}", "src/shared/**/*.{ts,tsx}"],
    rules: { "no-restricted-imports": ["error", { patterns: [legacyImports] }] },
  },
  {
    files: ["src/shared/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [
        legacyImports,
        {
          group: ["@/features", "@/features/**", "@/app", "@/app/**", "**/features", "**/features/**", "**/app", "**/app/**"],
          message: "Shared modules must not depend on features or app composition.",
        },
      ] }],
    },
  },
  globalIgnores([
    ".next/**",
    ".next-*/**",
    "next-env.d.ts",
    "playwright-report/**",
    "test-results/**",
  ]),
]);
