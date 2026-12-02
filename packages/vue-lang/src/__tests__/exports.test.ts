// exports.ts of react-lang 1.2: the public names the Vue package adds.
import { expect, it } from "vitest";
import { isProxy, reactive } from "vue";
import * as api from "../index.js";

it("exports the react-lang 1.2 API that has a Vue counterpart", () => {
  for (const name of [
    "Renderer",
    "RendererRoot",
    "RendererContent",
    "RendererDefaultContent",
    "RendererQueryLoading",
    "RendererQueryError",
    "RendererRetry",
    "useRendererQuery",
    "useStateField",
    "reactive",
    "isReactiveAssign",
    "defineAction",
    "defineFunction",
    "action",
    "steps",
    "ACTION_STEPS",
    "parseMessage",
    "buildMessage",
    "mergeStatements",
    "generatePrompt",
    "generateSystemPrompt",
  ]) {
    expect(api, name).toHaveProperty(name);
  }
  expect(api.Renderer.Root).toBe(api.RendererRoot);
  expect(api.Renderer.Retry).toBe(api.RendererRetry);
});

it("creates libraries that stay raw inside reactive state", () => {
  const library = api.createLibrary({ components: [] });
  const state = reactive({ library, derived: library.extend({}) });
  expect(isProxy(state.library)).toBe(false);
  expect(isProxy(state.derived)).toBe(false);
});
