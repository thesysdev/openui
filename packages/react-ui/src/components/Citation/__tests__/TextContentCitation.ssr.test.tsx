import { Renderer } from "@openuidev/react-lang";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { openuiChatLibrary } from "../../../genui-lib/openuiChatLibrary";

// [n] markers with no source behind them must stay in the text instead of
// being deleted. See https://github.com/thesysdev/openui/issues/1962

const text = (program: string) =>
  renderToStaticMarkup(
    <Renderer response={program} library={openuiChatLibrary} isStreaming={false} />,
  )
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();

const SOURCE = `{title: "Q3 report", sourceName: "acme.com", url: "https://acme.com/q3"}`;

describe("inline citations without a matching source", () => {
  it("keeps every marker as text when the card has no sources", () => {
    expect(
      text(`root = Card([t])
t = TextContent("Revenue rose 12% [1] and the index A[2] moved.")`),
    ).toBe("Revenue rose 12% [1] and the index A[2] moved.");
  });

  it("keeps out-of-range and [0] markers as text and still cites resolved ones", () => {
    const html = renderToStaticMarkup(
      <Renderer
        response={`root = Card([t], [${SOURCE}])
t = TextContent("Revenue rose 12% [1]. Step [2] has no source, nor [0] or [1][3].")`}
        library={openuiChatLibrary}
        isStreaming={false}
      />,
    );
    const plain = html
      .replace(/<[^>]+>/g, "")
      .replace(/\s+/g, " ")
      .trim();
    expect(plain).toContain("Step [2] has no source, nor [0] or [1][3].");
    expect(plain).not.toContain("12% [1]");
    expect(html).toContain("openui-citation");
  });
});
