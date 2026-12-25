import ts from "typescript-eslint";
import firebaseRulesPlugin from "@firebase/eslint-plugin-security-rules";
export default [
  {
    ignores: [
      "dist/**",
      "dist-test/**",
      "node_modules/**",
      "backend/**",
      "test-results/**",
    ],
  },
  firebaseRulesPlugin.configs["flat/recommended"],
  {
    files: ["**/*.ts", "**/*.tsx", "**/*.mjs"],
    languageOptions: { parser: ts.parser },
    rules: {
      "no-debugger": "error",
      "no-duplicate-case": "error",
      "no-dupe-keys": "error",
      "no-unreachable": "error",
      "no-fallthrough": "error",
      "no-unsafe-finally": "error",
      "no-async-promise-executor": "error",
      "no-constant-binary-expression": "error",
      "no-empty": ["error", { allowEmptyCatch: true }],
      "no-self-assign": "error",
    },
  },
];
