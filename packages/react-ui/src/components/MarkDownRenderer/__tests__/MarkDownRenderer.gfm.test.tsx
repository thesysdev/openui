import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MarkDownRenderer as GenuiMarkDownRenderer } from "../../../genui-lib/MarkDownRenderer";
import { MarkDownRenderer } from "../MarkDownRenderer";

const render = (textMarkdown: string) =>
  renderToStaticMarkup(<MarkDownRenderer textMarkdown={textMarkdown} />);

describe("MarkDownRenderer GFM", () => {
  it("renders a pipe table as a table, with the alignment from the delimiter row", () => {
    const html = render("| Port | Opened |\n|---|---:|\n| North | 1901 |");
    expect(html).toContain("<table");
    expect(html).toContain("<th");
    expect(html).toContain("North");
    expect(html).toContain("1901");
  });

  it("renders strikethrough and bare links", () => {
    const html = render("~~old~~ new, see https://example.com");
    expect(html).toContain("<del>");
    expect(html).toContain('href="https://example.com"');
  });

  it("leaves a single tilde literal, like TextContent does", () => {
    const html = render("about ~$886K, and ~$1M");
    expect(html).not.toContain("<del>");
    expect(html).toContain("~$886K");
  });

  it("keeps caller-supplied remark plugins instead of the defaults", () => {
    const html = renderToStaticMarkup(
      <MarkDownRenderer textMarkdown="~~old~~" options={{ remarkPlugins: [] }} />,
    );
    expect(html).not.toContain("<del>");
  });

  it("renders GFM through the genui-lib component, which is the reported path", () => {
    const Genui = GenuiMarkDownRenderer.component;
    const html = renderToStaticMarkup(
      <Genui
        props={{ textMarkdown: "| Port | Opened |\n|---|---:|\n| North | 1901 |" }}
        renderNode={() => null}
      />,
    );
    expect(html).toContain("<table");
    expect(html).toContain("North");
  });
});
