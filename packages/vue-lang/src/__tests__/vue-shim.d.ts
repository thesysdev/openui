// Single-file components used by the tests (the package itself ships no .vue files).
declare module "*.vue" {
  import type { DefineComponent } from "vue";
  const component: DefineComponent<{}, {}, any>;
  export default component;
}
