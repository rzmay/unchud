import tseslint from "typescript-eslint";
export default tseslint.config(
  {
    ignores: [
      ".local/**",
      "**/dist/**",
      "release/**",
      "test-results/**",
      "playwright-report/**",
    ],
  },
  ...tseslint.configs.recommended,
);
