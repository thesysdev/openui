import { createLibrary, generateSystemPrompt } from "@openuidev/lang-core";
import { expect, it } from "vitest";
import { componentGroups } from "../common/lib/componentGroups";
import { definitions } from "../common/lib/definitions";
import { functions } from "../common/lib/functions";
import { promptOptions } from "../common/lib/prompt-options";
import { reference, referencePrompt } from "./harness/reference";

const library = createLibrary({
  root: "Col",
  components: Object.values(definitions),
  functions,
  componentGroups,
});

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
