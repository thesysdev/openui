// lang-core renderer runtime (state defaults): streaming defaults, pristine defaults, initialState split.
import { flushPromises } from "@vue/test-utils";
import { expect, it } from "vitest";
import { render } from "./fixtures.js";

const program = '$name = "Ada Lovelace"\nroot = Stack([Text($name), Field("n", $name)])';

it("replaces a half-streamed default when the full declaration arrives", async () => {
  const view = render(program.slice(0, 13), { isStreaming: true });
  await view.wrapper.setProps({ response: program });
  await view.wrapper.setProps({ isStreaming: false });
  expect(view.texts()).toEqual(["Ada Lovelace"]);
});

it("never overwrites a user edit, and defaults do not fire onStateUpdate", async () => {
  const view = render(program);
  expect(view.states).toEqual([]);
  await view.type("n", "Grace");
  await view.wrapper.setProps({ response: program.replace("Ada Lovelace", "Linus") });
  await flushPromises();
  expect(view.texts()).toEqual(["Grace"]);
  expect(view.states.at(-1)).toEqual({ $name: "Grace" });
});

it("treats $-keys of initialState as bindings and the rest as form state", async () => {
  const view = render(program, {
    initialState: { $name: "Saved", contact: { email: { value: "a@b.c" } } },
  });
  await flushPromises();
  expect(view.texts()).toEqual(["Saved"]);
  expect(view.states).toEqual([]);
});

it("re-applies restored form fields when the declarations change, and only then", async () => {
  // As react-lang 1.2: restored entries re-apply per content key (declarations + initialState).
  const before = '$mode = "a"\nroot = Stack([Field("free")])';
  const view = render(before, { initialState: { free: { value: "restored" } } });
  const input = () => (view.wrapper.find("input").element as HTMLInputElement).value;
  await flushPromises();
  expect(input()).toBe("restored");
  expect(view.states).toEqual([]);
  await view.type("free", "edited");
  await view.wrapper.setProps({ response: before + "\n" });
  await flushPromises();
  expect(input()).toBe("edited");
  await view.wrapper.setProps({ response: before.replace('"a"', '"b"') });
  await flushPromises();
  expect(input()).toBe("restored");
});
