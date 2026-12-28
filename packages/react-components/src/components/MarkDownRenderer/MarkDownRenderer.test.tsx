import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { MarkDownRenderer } from "./MarkDownRenderer";

describe("MarkDownRenderer", () => {
  it("does not leak the hast node prop onto links and inline code", () => {
    const html = renderToStaticMarkup(
      createElement(MarkDownRenderer, {
        textMarkdown: "Use `npm i` and read [the docs](https://openui.com).",
      }),
    );

    const tags = html.match(/<(a|code)[^>]*>/g) ?? [];
    expect(tags.length).toBeGreaterThanOrEqual(2);
    for (const tag of tags) {
      expect(tag).not.toContain("node=");
    }
    expect(html).toContain('href="https://openui.com"');
    expect(html).toContain("npm i");
  });
});
