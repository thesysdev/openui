import { TestBed } from "@angular/core/testing";
import { afterEach, describe, expect, it } from "vitest";
import {
  injectIsStreaming,
  injectOpenUiContext,
  injectRenderNode,
  injectStateField,
  injectTriggerAction,
} from "./context";
import { injectRendererQuery } from "./renderer-slots";

describe("inject helpers outside a Renderer", () => {
  afterEach(() => TestBed.resetTestingModule());

  it.each<[string, () => unknown]>([
    ["injectOpenUiContext", () => injectOpenUiContext()],
    ["injectRenderNode", () => injectRenderNode()],
    ["injectTriggerAction", () => injectTriggerAction()],
    ["injectIsStreaming", () => injectIsStreaming()],
    ["injectStateField", () => injectStateField(() => ({ name: "x" }))],
  ])("%s throws an error naming itself and <openui-renderer>", (name, call) => {
    expect(() => TestBed.runInInjectionContext(call)).toThrow(
      new RegExp(`\\[openui\\] ${name}\\(\\) .*<openui-renderer>`),
    );
  });

  it("injectRendererQuery throws an error naming itself and <openui-renderer>", () => {
    expect(() => TestBed.runInInjectionContext(() => injectRendererQuery())).toThrow(
      /\[openui\] injectRendererQuery\(\) .*<openui-renderer>/,
    );
  });
});
