import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import { defineComponent as defineVueComponent, h, nextTick } from "vue";
import { z } from "zod/v4";
import { Renderer } from "../Renderer.js";
import { createLibrary, defineComponent } from "../library.js";
import { createFormValidation } from "../validation.js";

const flush = async () => {
  for (let i = 0; i < 5; i++) {
    await new Promise((r) => setTimeout(r, 0));
    await nextTick();
  }
};

const Text = defineComponent({
  name: "Text",
  props: z.object({ text: z.string() }),
  description: "",
  component: defineVueComponent({
    props: ["props"],
    setup: (p) => () => h("p", (p.props as { text: string }).text),
  }),
});

describe("Renderer attribute fallthrough", () => {
  it("class, style, id, data-* and listeners land on the root element", async () => {
    const library = createLibrary({ root: "Text", components: [Text] });
    const onClick = vi.fn();
    const wrapper = mount(Renderer, {
      props: { library, response: 'root = Text("hi")' },
      attrs: { class: "chat", style: "color: red", id: "msg", "data-x": "1", onClick },
    });
    await flush();
    // The outermost element (the Renderer itself renders a fragment around it).
    const root = wrapper.find("div").element as HTMLElement;
    expect(wrapper.findAll("[id]")).toHaveLength(1);
    expect(root.className).toBe("chat");
    expect(root.style.color).toBe("red");
    expect(root.id).toBe("msg");
    expect(root.getAttribute("data-x")).toBe("1");
    expect(root.textContent).toBe("hi");
    await wrapper.find("p").trigger("click");
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe("useFormValidation errors", () => {
  it("a destructured errors object follows validation", () => {
    const form = createFormValidation();
    const { errors } = form;
    form.validateField("email", "", [{ type: "required" }]);
    expect(errors["email"]).toBeTruthy();
    form.clearFieldError("email");
    expect(errors["email"]).toBeUndefined();
  });
});

describe("a component without a props option", () => {
  it("receives props and renderNode", async () => {
    const seen: Record<string, unknown>[] = [];
    const Plain = defineComponent({
      name: "Plain",
      props: z.object({ text: z.string() }),
      description: "",
      component: defineVueComponent({
        setup(_p, { attrs }) {
          return () => {
            seen.push({ ...attrs });
            return h("span", (attrs["props"] as { text: string } | undefined)?.text);
          };
        },
      }),
    });
    const library = createLibrary({ root: "Plain", components: [Plain] });
    const wrapper = mount(Renderer, { props: { library, response: 'root = Plain("hey")' } });
    await flush();
    expect(wrapper.text()).toBe("hey");
    expect(typeof seen.at(-1)!["renderNode"]).toBe("function");
  });
});
