// react-lang fires onError and onParseResult from effects, after the DOM update.
import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, expect, it } from "vitest";
import { createLibrary } from "../library.js";
import { Renderer } from "../Renderer.js";
import { Stack, Text } from "./fixtures.js";

const library = createLibrary({ root: "Stack", components: [Stack, Text] });

afterEach(() => {
  document.body.innerHTML = "";
});

it("calls onError and onParseResult after the DOM shows the render", async () => {
  const seen: string[] = [];
  const dom = () => [...document.querySelectorAll(".text")].map((t) => t.textContent).join(",");
  const wrapper = mount(Renderer, {
    attachTo: document.body,
    props: {
      library,
      response: 'root = Stack([Text("a")])',
      isStreaming: false,
      onError: (errors) => seen.push(`onError[${errors.length}] dom=${dom()}`),
      onParseResult: () => seen.push(`onParseResult dom=${dom()}`),
    },
  });
  await flushPromises();
  expect(seen).toEqual(["onError[0] dom=a", "onParseResult dom=a"]);

  seen.length = 0;
  await wrapper.setProps({ response: 'root = Stack([Text("b"), Nope("x")])' });
  await flushPromises();
  // The update's render shows "b" (not "a") when the callbacks run.
  expect(seen).toEqual(["onError[1] dom=b", "onParseResult dom=b"]);
  wrapper.unmount();
});
