import solid from "eslint-plugin-solid/configs/typescript";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  // eslint walks the directory, not git: local caches (`.buncache/`, `.buntmp/`) and a sibling
  // checkout's scratch dirs would otherwise add thousands of third-party errors that CI never sees.
  {
    ignores: [
      "**/dist/**",
      "**/node_modules/**",
      "**/.vite/**",
      "**/.buncache/**",
      "**/.buntmp/**",
    ],
  },
  ...tseslint.configs.recommended,
  {
    files: ["apps/web/**/*.{ts,tsx}"],
    ...solid,
    languageOptions: {
      ...solid.languageOptions,
      globals: globals.browser,
    },
  },
  {
    files: ["apps/api/**/*.ts"],
    languageOptions: { globals: { ...globals.node, Bun: "readonly" } },
  },
);
