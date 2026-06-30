import tseslint from "typescript-eslint";
import obsidianmd from "eslint-plugin-obsidianmd";
import globals from "globals";
import eslintConfigPrettier from "eslint-config-prettier/flat";
import { defineConfig, globalIgnores } from "eslint/config";

export default defineConfig(
  globalIgnores([
    "node_modules",
    "main.js",
    "package.json",
    "package-lock.json",
    "versions.json",
    "tsconfig.json",
  ]),
  {
    languageOptions: {
      parserOptions: {
        projectService: {
          allowDefaultProject: ["eslint.config.mts", "manifest.json"],
        },
        tsconfigRootDir: import.meta.dirname,
        extraFileExtensions: [".json"],
      },
    },
  },
  {
    files: ["**/*.ts", "**/*.mts"],
    languageOptions: { globals: { ...globals.browser } },
    extends: [
      tseslint.configs.strictTypeChecked,
      tseslint.configs.stylisticTypeChecked,
    ],
  },
  {
    files: ["**/*.mjs"],
    languageOptions: { globals: { ...globals.node } },
    extends: [tseslint.configs.strict, tseslint.configs.stylistic],
  },
  ...obsidianmd.configs.recommended,
  eslintConfigPrettier,
);
