// eslint-config-next 16 ships flat config directly. Routing it through
// FlatCompat makes the legacy schema validator serialize the react plugin and
// blow up on a circular structure, so we consume the flat entry points as-is.
// `flatten` tolerates either shape (array or single config object) so a patch
// release cannot break the lint job.
import next from "eslint-config-next";
import nextTs from "eslint-config-next/typescript";

const flatten = (mod) => {
  const value = mod?.default ?? mod;
  return Array.isArray(value) ? value : [value];
};

export default [
  { ignores: [".next/**", "node_modules/**", "next-env.d.ts", "*.tsbuildinfo"] },
  ...flatten(next),
  ...flatten(nextTs),
  {
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      "@typescript-eslint/no-explicit-any": "error",
    },
  },
];
