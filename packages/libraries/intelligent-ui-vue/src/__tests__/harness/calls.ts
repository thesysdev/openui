/** Evaluates @function calls through lang-core, as a page does. */
import { z } from "zod/v4";
import { tagged } from "./page.ts";

export interface Call {
  function: string;
  source: string;
}
export interface Answer extends Call {
  value: unknown;
  errors: unknown[];
}
export function evaluateCalls(
  core: any,
  functions: any[],
  calls: Call[],
  random: () => () => number,
): Answer[] {
  // One component whose property takes any value; each program puts a call there.
  const props = z.object({ value: z.any().optional() });
  const library = core.createLibrary({
    root: "Probe",
    components: [core.defineComponent({ name: "Probe", props, description: "", component: null })],
    functions,
  });
  const realRandom = Math.random;
  try {
    return calls.map(({ function: name, source }) => {
      let errors: any[] = [];
      const runtime = core.createRendererRuntime({
        library,
        callbacks: () => ({ onError: (list: any[]) => (errors = list) }),
      });
      runtime.render(source, false);
      // State fills in once the page is mounted; only then is the call answered.
      runtime.mount();
      Math.random = random();
      const { tree } = runtime.render(source, false);
      runtime.commit();
      runtime.unmount();
      return {
        function: name,
        source,
        value: tagged(tree.root?.props.value),
        // JavaScript's own messages name variables, which a bundler renames.
        errors: errors.map(({ code, message }) => ({
          code,
          message: String(message).replace(/threw: \S+ is not /, "threw: something is not "),
        })),
      };
    });
  } finally {
    Math.random = realRandom;
  }
}
