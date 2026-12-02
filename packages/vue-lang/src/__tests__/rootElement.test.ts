import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, nextTick, ref, vShow, withDirectives } from "vue";
import { Renderer } from "../Renderer.js";
import { library } from "./fixtures.js";

const RESPONSE = 'root = Stack([Text("hi")])';

afterEach(() => vi.restoreAllMocks());

// As in 0.4, <Renderer> without a slot has a single root div, so what Vue applies to a
// component's root element (scoped-style ids, directives, $el) reaches it.
describe("Renderer root element", () => {
  function mountInParent(visible = ref(true)) {
    const Parent = defineComponent({
      __scopeId: "data-v-parent",
      setup() {
        return () =>
          h("main", [
            withDirectives(h(Renderer, { class: "msg", library, response: RESPONSE }), [
              [vShow, visible.value],
            ]),
          ]);
      },
    } as Parameters<typeof defineComponent>[0]);
    return mount(Parent);
  }

  it("carries the parent's scoped-style attribute next to its class", async () => {
    const wrapper = mountInParent();
    await flushPromises();
    const root = wrapper.find("main > div");
    expect(root.classes()).toContain("msg");
    expect(root.attributes()).toHaveProperty("data-v-parent");
  });

  it("is hidden by v-show without a non-element-root warning", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const visible = ref(true);
    const wrapper = mountInParent(visible);
    await flushPromises();
    visible.value = false;
    await nextTick();
    expect((wrapper.find("main > div").element as HTMLElement).style.display).toBe("none");
    expect(warn.mock.calls.map(String).join("\n")).not.toContain("non-element root");
  });

  it("is the instance's $el", async () => {
    const wrapper = mountInParent();
    await flushPromises();
    const el = wrapper.findComponent(Renderer).vm.$el as Node;
    expect(el.nodeName).toBe("DIV");
    expect(el).toBe(wrapper.find("main > div").element);
  });
});
