import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MarkDownRenderer } from "../MarkDownRenderer";

// react-markdown passes the hast `node` to custom components; it must not reach the DOM.
// See https://github.com/thesysdev/openui/issues/1964
describe("MarkDownRenderer", () => {
  it("does not forward the hast node to links and inline code", () => {
    const html = renderToStaticMarkup(
      <MarkDownRenderer textMarkdown="Use `npm i` and read [the docs](https://openui.com)." />,
    );

    expect(html).toContain('<code class="openui-markdown-renderer-code">npm i</code>');
    expect(html).toContain('href="https://openui.com"');
    expect(html).not.toContain("node=");
  });
});
