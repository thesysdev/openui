/** The helpers for what Vue does differently from React. */
import { Renderer } from "@openuidev/vue-lang";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { defineComponent, nextTick, ref, shallowRef } from "vue";
import { library, ThemeProvider } from "../index";
import { usePageEffect } from "../vue/effect";
import { useUniqueId } from "../vue/id";
import { onEdit } from "../vue/input";
import { optionalBoolean } from "../vue/props";
import { style, svgAttributes } from "../vue/style";
import { act } from "./harness/page";
import { reference } from "./harness/reference";
import { closeAll, draw, mount, preload, settle, start } from "./harness/vue";

start(reference("theme").header.clock);
beforeAll(() => preload([]), 60_000);
afterEach(closeAll);

describe("style", () => {
  it("adds px to a length and leaves other numbers alone", () =>
    expect(
      style({
        width: 12,
        marginTop: -3.5,
        top: 0,
        flexGrow: 1,
        zIndex: 4,
        opacity: 0.5,
        "--at": 3,
      }),
    ).toEqual({
      width: "12px",
      "margin-top": "-3.5px",
      top: "0",
      "flex-grow": "1",
      "z-index": "4",
      opacity: "0.5",
      "--at": "3",
    }));
  it("writes a browser's own properties as CSS does, which a server needs", () =>
    expect(style({ WebkitLineClamp: 2 })).toEqual({ "-webkit-line-clamp": "2" }));
  it("leaves out what a browser would not take from React", () =>
    expect(style({ color: "red !important", background: "blue! IMPORTANT ", gap: 4 })).toEqual({
      gap: "4px",
    }));
  it("leaves out what has no value", () =>
    expect(style({ width: undefined, color: "", height: "2em" })).toEqual({ height: "2em" }));
});

describe("svgAttributes", () => {
  it("writes the names SVG knows", () =>
    expect(
      svgAttributes({ strokeWidth: 2, textAnchor: "middle", viewBox: "0 0 1 1", cx: 3 }),
    ).toEqual({ "stroke-width": 2, "text-anchor": "middle", viewBox: "0 0 1 1", cx: 3 }));
  it("leaves out what is not text or a number", () =>
    expect(svgAttributes({ fill: Object, stroke: undefined, r: null, x: 0 })).toEqual({ x: 0 }));
});

it("optionalBoolean is what was written, and undefined when left out", () => {
  const seen: unknown[] = [];
  const View = defineComponent({
    props: { open: optionalBoolean },
    setup: (props) => () => void seen.push(props.open),
  });
  const view = mount(() => [
    <View />,
    <View open={false} />,
    <View open />,
    <View open={null} />,
    <View open={"" as never} />,
  ]);
  expect(seen).toEqual([undefined, false, true, null, ""]);
  expect(view.warnings).toEqual([]);
});

describe("onEdit", () => {
  const field = (accept: (value: string) => string | undefined) => {
    const value = ref("ab");
    const edit = onEdit(
      (next) => (value.value = accept(next) ?? value.value),
      () => value.value,
    );
    const view = mount(() => <input value={value.value} onInput={edit} />);
    return { value, input: view.host.querySelector("input")!, host: view.host };
  };
  it("follows every keystroke", async () => {
    const { value, host } = field((next) => next);
    await act(host, { on: "input", input: "abc" });
    expect(value.value).toBe("abc");
  });
  it("puts back what the program refuses", async () => {
    const { value, input, host } = field(() => undefined);
    await act(host, { on: "input", input: "abc" });
    await nextTick();
    expect([value.value, input.value]).toEqual(["ab", "ab"]);
  });
  it("shows what the program made of it", async () => {
    const { input, host } = field((next) => next.toUpperCase().slice(0, 3));
    await act(host, { on: "input", input: "ABCd" });
    await nextTick();
    expect(input.value).toBe("ABC");
  });
});

describe("usePageEffect", () => {
  it("runs once the page shows a change, and undoes the run before", async () => {
    const log: string[] = [];
    const label = shallowRef("a");
    const other = shallowRef(0);
    const View = defineComponent({
      setup() {
        const row = shallowRef<HTMLElement>();
        usePageEffect(
          () => [label.value, other.value > 5] as const,
          ([now]) => {
            log.push(`${now} on page: ${row.value?.textContent}`);
            return () => void log.push(`undo ${now}`);
          },
        );
        return () => <p ref={row}>{label.value}</p>;
      },
    });
    const view = mount(() => <View />);
    expect(log).toEqual(["a on page: a"]);
    // Read by the effect, but its answer is the same.
    other.value = 1;
    await nextTick();
    expect(log).toHaveLength(1);
    label.value = "b";
    await nextTick();
    expect(log.splice(1)).toEqual(["undo a", "b on page: b"]);
    view.close();
    expect(log.splice(1)).toEqual(["undo b"]);
    label.value = "c";
    await nextTick();
    expect(log).toHaveLength(1);
  });
  it("runs once at the start, also when it needs an element that was just drawn", async () => {
    const log: string[] = [];
    const View = defineComponent({
      setup() {
        const row = shallowRef<HTMLElement>();
        usePageEffect(
          () => [row.value] as const,
          ([el]) => {
            log.push(`run ${el?.textContent}`);
            return () => void log.push("undo");
          },
        );
        return () => <p ref={row}>a</p>;
      },
    });
    mount(() => <View />);
    await settle();
    expect(log).toEqual(["run a"]);
  });
});

describe("two apps on one page", () => {
  it("useUniqueId never gives the same id", () => {
    const seen: string[] = [];
    const Id = defineComponent({
      setup: () => {
        seen.push(useUniqueId());
        return () => null;
      },
    });
    for (let i = 0; i < 3; i++) mount(() => [<Id />, <Id />]);
    expect(new Set(seen).size).toBe(6);
  });

  it("keep their own fields and themes", async () => {
    const source = 'root = Col([Slider($n, 0, 9, 1, "Days"), Text("n " + $n)])\n$n = 3';
    const one = draw(source);
    const two = draw(source);
    await settle();
    const ids = [...document.body.querySelectorAll("[id]")].map(({ id }) => id);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
    for (const { host } of [one, two]) {
      const label = host.querySelector("label")!;
      // A click on a label goes to the first element on the page with that id.
      expect(document.getElementById(label.htmlFor)).toBe(host.querySelector("input"));
      expect(label.control).toBe(host.querySelector("input"));
    }
    await act(one.host, { on: "input", input: "7" });
    await settle();
    expect(one.host.textContent).toContain("n 7");
    expect(two.host.textContent).toContain("n 3");
  });

  it("have themes that do not touch each other, also when one leaves", async () => {
    const themed = (color: string) =>
      mount(() => (
        <ThemeProvider lightTheme={{ intelligentChart1: color }}>{() => <p>a</p>}</ThemeProvider>
      ));
    const views = [themed("#111111"), themed("#222222")];
    await settle();
    const rulesOf = (host: Element) => {
      const scope = host.firstElementChild!.className;
      return [...document.querySelectorAll("style[data-openui-intelligent-theme]")]
        .map((tag) => tag.textContent!)
        .filter((text) => text.includes(`.${scope},`));
    };
    const [one, two] = views.map(({ host }) => rulesOf(host));
    expect([one.length, two.length]).toEqual([1, 1]);
    expect(one[0]).toContain("#111111");
    expect(two[0]).toContain("#222222");
    views[0].close();
    expect(rulesOf(views[1].host)).toEqual(two);
    expect(document.querySelectorAll("style[data-openui-intelligent-theme]")).toHaveLength(1);
    views[1].close();
    expect(document.querySelectorAll("style[data-openui-theme]")).toHaveLength(0);
  });
});

describe("ThemeProvider", () => {
  it("follows its settings", async () => {
    const mode = ref<"light" | "dark">("light");
    const view = mount(() => <ThemeProvider mode={mode.value}>{() => <p>a</p>}</ThemeProvider>);
    const root = view.host.firstElementChild!;
    const tag = () => document.querySelector("style[data-openui-intelligent-theme]")!.textContent;
    expect(tag()).toContain("color-scheme: light");
    mode.value = "dark";
    await settle();
    expect(root.getAttribute("data-openui-intelligent-mode")).toBe("dark");
    expect(tag()).toContain("color-scheme: dark");
    view.close();
  });

  it("comes with a program, unless the app has one around it", async () => {
    const alone = draw('root = Col([Text("a")])');
    const inside = mount(() => (
      <ThemeProvider mode="dark">
        {() => <Renderer response={'root = Col([Text("a")])'} library={library} />}
      </ThemeProvider>
    ));
    await settle();
    const modes = ({ host }: { host: Element }) =>
      [...host.querySelectorAll("[data-openui-intelligent-mode]")].map((one) =>
        one.getAttribute("data-openui-intelligent-mode"),
      );
    expect(modes(alone)).toEqual(["light"]);
    expect(modes(inside)).toEqual(["dark"]);
  });

  it("warns about a key it does not know", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    // A mistyped key, as an app without TypeScript could pass it.
    const theme = { intelligentChrt1: "#000", interactiveAccentDefualt: "#000" } as object;
    mount(() => <ThemeProvider lightTheme={theme}>{() => null}</ThemeProvider>);
    expect(warn.mock.calls.flat().join("\n")).toContain('"interactiveAccentDefault"');
    warn.mockRestore();
  });
});
