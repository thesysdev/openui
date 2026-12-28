// @vitest-environment node
/** The source has none of the mistakes that Vue makes no fuss about. See harness/rules.ts. */
import { readdirSync, readFileSync } from "node:fs";
import { join, matchesGlob, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { problems, ruleNames } from "./harness/rules";

const src = join(import.meta.dirname, "..");
const files = readdirSync(src, { recursive: true, encoding: "utf8" })
  .filter((file) => /\.tsx?$/.test(file) && !file.startsWith("__tests__"))
  .map((file) => join(src, file));

it("finds nothing in the library", () => {
  expect(files.length).toBeGreaterThan(80);
  expect(files.flatMap((file) => problems(file, readFileSync(file, "utf8")))).toEqual([]);
});

describe("files that register CSS rules", () => {
  const { sideEffects } = JSON.parse(readFileSync(join(src, "../package.json"), "utf8")) as {
    sideEffects: string[];
  };
  const listed = (file: string) => sideEffects.some((glob) => matchesGlob(file, glob));
  const registering = files
    .filter((file) => /(=|:) (css|keyframes)`/.test(readFileSync(file, "utf8")))
    .map((file) => `./src/${relative(src, file)}`);

  // A bundler leaves out a file that is not listed, and the rules end up in another order.
  it("are kept by bundlers", () => {
    expect(registering.length).toBeGreaterThan(15);
    const needed = [...registering, "./src/index.ts", "./src/common/styles.ts"];
    expect(needed.filter((file) => !listed(file))).toEqual([]);
    const built = needed.map((file) => file.replace("./src/", "./dist/").replace(/\.ts$/, ".mjs"));
    expect(built.filter((file) => !listed(file))).toEqual([]);
  });

  it("are read in the order of common/styles.ts", () => {
    const styles = readFileSync(join(src, "common/styles.ts"), "utf8");
    const imported = [...styles.matchAll(/^import "\.\/(.*)";$/gm)].map(([, file]) => file);
    const own = registering
      .map((file) => file.replace("./src/common/", "").replace(/\.ts$/, ""))
      .filter((file) => !file.startsWith("react-components/"));
    expect(imported[0]).toBe("react-components");
    expect(imported.slice(1).sort()).toEqual(own.sort());
  });
});

/** For each rule, code that breaks it and code that does not. */
const cases: Record<string, { bad: string[]; good: string[]; file?: string }> = {
  "a property taken apart in setup never updates again": {
    bad: [
      "bind(x, ({ props }) => () => <p>{props.text}</p>)",
      "bind(x, (p) => { const { text } = p.props; return () => <p>{text}</p>; })",
      "bind(x, (p) => { const text = p.props.text; return () => <p>{text}</p>; })",
      "defineComponent({ setup({ text }) { return () => <p>{text}</p>; } })",
      "defineComponent({ setup: (props) => { const { text } = props; return () => <p>{text}</p>; } })",
    ],
    good: [
      "bind(x, (p) => () => { const { text } = p.props; return <p>{text}</p>; })",
      "defineComponent({ setup(props, { slots }) { const text = () => props.text; return () => <p>{text()}{slots.default?.()}</p>; } })",
    ],
  },
  "a boolean property left out becomes false": {
    bad: [
      "defineComponent({ props: { open: Boolean } })",
      "defineComponent({ props: { open: [Boolean, String] } })",
      "defineComponent({ props: { open: { type: Boolean as PropType<boolean> } } })",
    ],
    good: [
      "defineComponent({ props: { open: { type: Boolean, default: undefined }, name: String } })",
      "defineComponent({ props: { open: optionalBoolean } })",
    ],
  },
  "a ref always counts as true: read its value": {
    bad: [
      "const streaming = useIsStreaming(); const off = () => <button disabled={streaming} />",
      "const formName = useFormName(); trigger(message, formName, plan)",
    ],
    good: [
      "const streaming = useIsStreaming(); const off = () => <button disabled={streaming.value} />",
      "const formName = useFormName(); trigger(message, formName?.value, plan)",
      "const streaming = useIsStreaming(); const view = () => <MathView streaming={streaming.value} />",
    ],
  },
  "Vue writes this attribute as it is, or listens for something else": {
    bad: [
      '<label htmlFor="a" />',
      '<p className="a" />',
      '<path strokeWidth="2" />',
      "<input onChange={edit} />",
      "<textarea onChange={edit} />",
      "<div onBlur={close} />",
      "<div tabIndex={0} />",
    ],
    good: [
      '<label for="a" class="b" />',
      '<svg viewBox="0 0 1 1" preserveAspectRatio="none" stroke-width="2" />',
      "<input onInput={edit} onBlur={check} />",
      "<Slider onChange={edit} />",
      "<div onFocusout={close} />",
    ],
  },
  "a number in a style is dropped unless `style` adds its px": {
    bad: [
      "<p style={{ width: 12 }} />",
      "<p style={{ width: wide }} />",
      "<p style={a ? { gap: 4 } : undefined} />",
    ],
    good: ["<p style={style({ width: 12 })} />", '<p style={{ display: "contents" }} />'],
  },
  "the children of a component must be a function": {
    bad: [
      "<Col><p /></Col>",
      "<Col>text</Col>",
      "<Col>{nodes()}</Col>",
      "<Col>{() => a}{() => b}</Col>",
      "<Col>{{ item: nodes() }}</Col>",
    ],
    good: [
      "<Col>{() => <p />}</Col>",
      "<Col>{draw}</Col>",
      "<Col />",
      "<p>{nodes()}</p>",
      "<Col>{{ item: () => <p /> }}</Col>",
      '<Teleport to="body"><p /></Teleport>',
    ],
  },
  "a class next to {...attrs} replaces the one passed from outside": {
    bad: ['<p {...attrs} class="a" />', '<p class="a" {...attrs} />'],
    good: ['<p {...mergeProps(attrs, { class: "a" })} />', '<p {...label} class="a" />'],
  },
  "several elements side by side lose what is passed from outside": {
    bad: ["defineComponent({ setup: () => () => <><p /><p /></> })"],
    good: [
      "defineComponent({ inheritAttrs: false, setup: () => () => <><p /><p /></> })",
      "defineComponent({ setup: () => () => <div><p /><p /></div> })",
    ],
  },
  "ids are only unique across apps through useUniqueId": {
    bad: ['import { useId } from "vue";'],
    good: ['import { useUniqueId } from "../vue/id";'],
  },
  "the common code has no framework in it": {
    file: "/src/common/shared/a.ts",
    bad: [
      'import { h } from "vue";',
      'import { style } from "../../vue/style";',
      'import type { CSSProperties } from "react";',
      'export * from "@openuidev/react-components";',
    ],
    good: [
      'import { css } from "../react-components";',
      'import { reactive } from "@openuidev/vue-lang";',
    ],
  },
  "lang-core marks schemas in lists of its own: use the copy vue-lang has": {
    bad: [
      'import { reactive } from "@openuidev/lang-core/runtime";',
      'import { defineComponent, tagSchemaId } from "@openuidev/lang-core";',
      'import * as core from "@openuidev/lang-core";',
    ],
    good: [
      'import { reactive } from "@openuidev/vue-lang";',
      'import type { ElementNode } from "@openuidev/lang-core";',
      'import { defineComponent } from "@openuidev/lang-core";',
    ],
  },
};

it("has an example for every rule", () => expect(Object.keys(cases)).toEqual(ruleNames));

describe.each(Object.entries(cases))("%s", (rule, { bad, good, file = "/src/lib/a.tsx" }) => {
  it.each(bad)("catches %s", (code) =>
    expect(problems(file, code).filter((one) => one.includes(rule))).not.toEqual([]),
  );
  it.each(good)("accepts %s", (code) => expect(problems(file, code)).toEqual([]));
});
