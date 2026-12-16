// react-lang Renderer.tsx RendererRoot … RendererRetry: Root, Content, DefaultContent, QueryLoading, QueryError, Retry.
import { flushPromises, mount } from "@vue/test-utils";
import { expect, it, vi } from "vitest";
import { defineComponent as defineVueComponent, h, nextTick } from "vue";
import { Renderer, useRendererQuery } from "../Renderer.js";
import type { ToolProviderInput } from "../index.js";
import { library } from "./fixtures.js";

const response = 'd = Query("load", {}, {n: 0})\nroot = Stack([Text("n=" + d.n)])';

function composed(toolProvider: ToolProviderInput) {
  const Status = defineVueComponent({
    setup() {
      const query = useRendererQuery();
      return () =>
        h("em", query.value.isLoading ? "loading" : `errors:${query.value.errors.length}`);
    },
  });
  return mount(Renderer.Root, {
    props: { library, response, toolProvider },
    slots: {
      default: () => [
        h(Renderer.Content),
        h(Renderer.QueryLoading, () => h("i", "wait")),
        h(Renderer.QueryError, () => h("u", "failed")),
        h(Renderer.Retry, () => "Retry"),
        h(Status),
      ],
    },
  });
}

it("shows loading feedback, then content", async () => {
  const wrapper = composed({ load: async () => ({ n: 1 }) });
  // React timing: queries are submitted after mount (an effect), so loading shows on the next render.
  await nextTick();
  expect(wrapper.find("i").text()).toBe("wait");
  expect(wrapper.find("em").text()).toBe("loading");
  await flushPromises();
  expect(wrapper.find("i").exists()).toBe(false);
  expect(wrapper.find(".text").text()).toBe("n=1");
});

it("hides content on a query failure and retries it", async () => {
  const load = vi.fn().mockRejectedValueOnce(new Error("down")).mockResolvedValue({ n: 2 });
  const wrapper = composed({ load });
  await flushPromises();
  expect(wrapper.find("u").text()).toBe("failed");
  expect(wrapper.find("[hidden]").exists()).toBe(true);
  expect(wrapper.find("em").text()).toBe("errors:1");
  await wrapper.find("button").trigger("click");
  await flushPromises();
  expect(load).toHaveBeenCalledTimes(2);
  expect(wrapper.find("u").exists()).toBe(false);
  expect(wrapper.find(".text").text()).toBe("n=2");
});

it("dims the default content while loading", async () => {
  const wrapper = mount(Renderer, {
    props: { library, response, toolProvider: { load: () => new Promise(() => {}) } },
  });
  // React timing: queries are submitted after mount (an effect), so loading shows on the next render.
  await nextTick();
  expect(wrapper.find('[role="status"]').exists()).toBe(true);
  expect(wrapper.find('[style*="opacity: 0.7"]').exists()).toBe(true);
});

it("runs every click listener of Retry before retrying", async () => {
  const load = vi.fn().mockRejectedValueOnce(new Error("down")).mockResolvedValue({ n: 3 });
  const first = vi.fn();
  const second = vi.fn();
  const wrapper = mount(Renderer.Root, {
    props: { library, response, toolProvider: { load } },
    slots: {
      default: () => [
        h(Renderer.Content),
        h(Renderer.Retry, { onClick: [first, second] }, () => "Retry"),
      ],
    },
  });
  await flushPromises();
  await wrapper.find("button").trigger("click");
  await flushPromises();
  expect(first).toHaveBeenCalledTimes(1);
  expect(second).toHaveBeenCalledTimes(1);
  expect(wrapper.find(".text").text()).toBe("n=3");
});
