import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const config = [
  ...nextVitals,
  ...nextTs,
  {
    // google-apps-script/ adalah proyek Apps Script terpisah (fungsi global lintas file).
    ignores: ["node_modules/**", ".next/**", "src/generated/**", "playwright-report/**", "test-results/**", "next-env.d.ts", "google-apps-script/**"],
  },
  {
    rules: {
      // Thumbnail kursus dapat berasal dari URL eksternal apa pun, jadi memakai <img> biasa.
      "@next/next/no-img-element": "off",
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
];

export default config;
