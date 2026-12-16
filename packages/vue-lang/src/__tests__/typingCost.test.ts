import { expect, it } from "vitest";
import { h, type Ref } from "vue";
import { z } from "zod/v4";
import { useOpenUI } from "../context.js";
import { createLibrary, defineComponent } from "../library.js";
import { defineRenderer, Field, render, Stack, Text } from "./fixtures.js";

const ROWS = 200;
const program = `$q = ""
root = Stack([Probe(), Field("q", $q), ${Array.from({ length: ROWS }, (_, i) => `Text("r${i}")`).join(", ")}])`;

// Counts the reads of the Renderer's epoch from the moment `count` is called
let epoch: Ref<number> | undefined;
const Probe = defineComponent({
  name: "Probe",
  props: z.object({}),
  description: "captures the context's epoch",
  component: defineRenderer<Record<string, never>>(() => {
    epoch = useOpenUI().epoch as Ref<number>;
    return () => h("i");
  }),
});
const library = createLibrary({ root: "Stack", components: [Stack, Text, Field, Probe] });

function countReads(ref: Ref<number>): { reads: number } {
  const counter = { reads: 0 };
  const proto = Object.getPrototypeOf(ref);
  Object.defineProperty(ref, "value", {
    configurable: true,
    get() {
      counter.reads++;
      return Reflect.get(proto, "value", ref);
    },
    set(next) {
      Reflect.set(proto, "value", next, ref);
    },
  });
  return counter;
}

// Every store write bumps the epoch. An element that watches it on each write does work per
// element per keystroke, so typing slows down as the reply grows: only an element with a failed
// element to retry or an error to clear may read it.
it("does not read the epoch in every element on a keystroke", async () => {
  const view = render(program, { library });
  expect(view.texts()).toHaveLength(ROWS);
  const counter = countReads(epoch!);
  await view.type("q", "hello");
  expect(view.states.at(-1)).toEqual({ $q: "hello" });
  expect(counter.reads).toBeLessThan(ROWS / 10);
});
