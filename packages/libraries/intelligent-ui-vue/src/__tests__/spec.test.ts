import { generateSystemPrompt } from "@openuidev/vue-lang";
import { expect, it } from "vitest";
import { library, promptOptions } from "../index";
import { reference, referencePrompt } from "./harness/reference";

it("gives a model the same spec as the React library", () => {
  const spec = JSON.parse(JSON.stringify(library.toSpec())) as unknown;
  expect(spec).toEqual(reference("spec"));
  // The prompt lists components in this order.
  expect(JSON.stringify(spec)).toBe(JSON.stringify(reference("spec")));
});

it("gives a model the same system prompt as the React library", () => {
  expect(generateSystemPrompt({ library: library.toSpec(), promptOptions })).toBe(
    referencePrompt(),
  );
});
