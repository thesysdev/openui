// The Vue glue over the lang-core renderer runtime: live initialState and toolProvider getters,
// and a new runtime for a new library.
import { flushPromises } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import { createLibrary } from "../library.js";
import { Btn, Field, library, render, Stack, Text } from "./fixtures.js";

const PROGRAM = 'root = Stack([Field("d")])';
const input = (view: ReturnType<typeof render>) =>
  (view.wrapper.find('input[name="d"]').element as HTMLInputElement).value;

describe("renderer runtime glue", () => {
  it("keeps typed state when the app echoes each state update back as initialState", async () => {
    const onParseResult = vi.fn();
    const view = render(PROGRAM, { onParseResult });
    await flushPromises();
    await view.type("d", "typed");
    await view.wrapper.setProps({ initialState: { ...view.states.at(-1) } });
    await flushPromises();
    expect(input(view)).toBe("typed");
    expect(onParseResult).toHaveBeenCalledTimes(1);
    view.wrapper.unmount();
  });

  it("switches to no tool provider and back without a toolProvider-is-null error", async () => {
    const fetch = vi.fn(async () => ({ v: "fetched" }));
    const view = render('root = Stack([Text(q.v)])\nq = Query("fetch", {}, {v: "none"})', {
      toolProvider: { fetch },
    });
    await flushPromises();
    await view.wrapper.setProps({ toolProvider: null });
    await flushPromises();
    await view.wrapper.setProps({ toolProvider: { fetch } });
    await flushPromises();
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(view.texts()).toEqual(["fetched"]);
    const messages = view.errors.flat().map((e) => (e as { message: string }).message);
    expect(messages.filter((m) => m.includes("toolProvider is null"))).toEqual([]);
    view.wrapper.unmount();
  });

  it("a new library starts a new message: typed state resets", async () => {
    const onParseResult = vi.fn();
    const view = render(PROGRAM, { onParseResult });
    await flushPromises();
    await view.type("d", "typed");
    const next = createLibrary({ root: "Stack", components: [Stack, Text, Btn, Field] });
    expect(next).not.toBe(library);
    await view.wrapper.setProps({ library: next });
    await flushPromises();
    expect(input(view)).toBe("");
    expect(onParseResult).toHaveBeenCalledTimes(2);
    view.wrapper.unmount();
  });
});

describe("stored messages", () => {
  it("renders the content and reports an invalid scripts bundle as parse-failed, as react-lang", async () => {
    const { texts, errors } = render(
      ']]>openui:content\nroot = Stack([Text("kept")])\n]]>openui:scripts {"count":2}\n[]\n]]>openui:end\n',
    );
    await flushPromises();
    expect(texts()).toEqual(["kept"]);
    expect(errors.at(-1)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "parse-failed",
          message: expect.stringContaining("Invalid scripts bundle"),
        }),
      ]),
    );
  });
});
