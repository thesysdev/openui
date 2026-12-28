// @vitest-environment jsdom
import { Renderer } from "@openuidev/react-lang";
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openuiChatLibrary } from "../../../genui-lib/openuiChatLibrary";
import { MarkDownRenderer } from "../../MarkDownRenderer";
import { CardSourceProvider, Sources, type CardSource } from "../../Sources";
import { TextContentWrapper } from "../../TextContentWrapper";
import { ThemeProvider } from "../../ThemeProvider";
import { Citation } from "../Citation";

const sampleSources: CardSource[] = [
  { title: "Q3 report", sourceName: "acme.com", url: "https://acme.com/q3" },
  { title: "Annual filing", sourceName: "sec.gov", url: "https://sec.gov/filing" },
];

let container: HTMLDivElement;
let root: Root;
const originalResizeObserver = globalThis.ResizeObserver;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  if (!globalThis.ResizeObserver) {
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  globalThis.ResizeObserver = originalResizeObserver;
});

const render = (ui: ReactElement) => {
  act(() => {
    root.render(<ThemeProvider>{ui}</ThemeProvider>);
  });
};

describe("inline citations (#1963)", () => {
  it("shows citation numbers on inline citation buttons and matches the Sources strip", () => {
    render(
      <CardSourceProvider sources={sampleSources}>
        <TextContentWrapper textMarkdown="Revenue rose 12% [1] and grew again [1][2]." />
        <Sources />
      </CardSourceProvider>,
    );

    const buttons = [...container.querySelectorAll("button.openui-citation")];
    expect(buttons).toHaveLength(2);
    expect(buttons[0]?.textContent?.trim()).toBe("1");
    expect(buttons[0]?.getAttribute("aria-label")).toBe("Citation 1");
    expect(buttons[1]?.textContent?.trim()).toBe("1, 2");
    expect(buttons[1]?.getAttribute("aria-label")).toBe("Citations 1, 2");

    const sourceIndices = [...container.querySelectorAll(".openui-listed-source-item__index")].map(
      (el) => el.textContent?.trim(),
    );
    expect(sourceIndices).toEqual(["1", "2"]);
  });

  it("keeps fallback globe button when Citation is rendered directly without citationNumbers", async () => {
    await act(async () => {
      root.render(
        <ThemeProvider>
          <Citation sources={[{ ...sampleSources[0]!, faviconUrl: "" }]} />
        </ThemeProvider>,
      );
    });

    const button = container.querySelector("button.openui-citation");
    expect(button).not.toBeNull();
    expect(button?.getAttribute("aria-label")).toBe("Citations");
    expect(button?.querySelector(".openui-citation__number")).toBeNull();
    expect(button?.querySelector("svg")).not.toBeNull();
  });

  it("resolves [n] citations in MarkDownRenderer when inside CardSourceProvider", () => {
    render(
      <CardSourceProvider sources={sampleSources}>
        <MarkDownRenderer textMarkdown="Revenue rose 12% [1]." />
      </CardSourceProvider>,
    );

    const button = container.querySelector("button.openui-citation");
    expect(button).not.toBeNull();
    expect(button?.textContent?.trim()).toBe("1");
  });

  it("keeps [n] as plain text in MarkDownRenderer when no sources are provided", () => {
    render(<MarkDownRenderer textMarkdown="Revenue rose 12% [1]." />);

    expect(container.querySelector("button.openui-citation")).toBeNull();
    expect(container.textContent).toContain("Revenue rose 12% [1].");
  });

  it("skips citation markers inside links and inline code", () => {
    render(
      <CardSourceProvider sources={sampleSources}>
        <TextContentWrapper textMarkdown="See [the report [1]](https://acme.com/q3) and [**bold [2]**](https://sec.gov/filing) and `[1]` [2]." />
      </CardSourceProvider>,
    );

    const links = [...container.querySelectorAll("a")];
    expect(links).toHaveLength(2);
    expect(links[0]?.querySelector("button.openui-citation")).toBeNull();
    expect(links[0]?.textContent).toBe("the report [1]");
    expect(links[1]?.querySelector("button.openui-citation")).toBeNull();
    expect(links[1]?.textContent).toBe("bold [2]");

    const code = container.querySelector("code");
    expect(code?.textContent).toBe("[1]");

    const buttons = [...container.querySelectorAll("button.openui-citation")];
    expect(buttons).toHaveLength(1);
    expect(buttons[0]?.textContent?.trim()).toBe("2");
  });

  it("resolves [n] citations in genui Table cells when inside Card with sources", () => {
    const program = `
root = Card([tbl], [{title: "Q3 report", sourceName: "acme.com", url: "https://acme.com/q3"}])
tbl = Table([Col("Metric", ["Revenue"]), Col("Note", ["Up 12% [1]"])])
`;
    render(<Renderer response={program} library={openuiChatLibrary} />);

    const button = container.querySelector("td button.openui-citation");
    expect(button).not.toBeNull();
    expect(button?.textContent?.trim()).toBe("1");
  });

  it("resolves [n] citations in genui ListBlock items when inside Card with sources", () => {
    const program = `
root = Card([lst], [{title: "Q3 report", sourceName: "acme.com", url: "https://acme.com/q3"}, {title: "Annual filing", sourceName: "sec.gov", url: "https://sec.gov/filing"}])
lst = ListBlock([ListItem("Q3 growth [1]", "Confirmed in filing [2]")])
`;
    render(<Renderer response={program} library={openuiChatLibrary} />);

    const buttons = [...container.querySelectorAll("button.openui-citation")];
    expect(buttons).toHaveLength(2);
    expect(buttons.map((b) => b.textContent?.trim())).toEqual(["1", "2"]);
  });
});
