import { createConfigForNuxt } from "@nuxt/eslint-config/flat";

export default createConfigForNuxt().append(
  {
    ignores: [".nuxt/**", ".output/**", "node_modules/**"],
  },
  {
    // Copied from shadcn-vue: keep them as the registry ships them.
    files: ["app/components/ui/**"],
    rules: {
      "vue/require-default-prop": "off",
      "no-useless-assignment": "off",
    },
  },
);
