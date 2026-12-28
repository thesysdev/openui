import { render, screen } from "@testing-library/react";
import { createElement } from "react";
import { describe, expect, it } from "vitest";
import {
  CardSourceProvider,
  getFaviconUrl,
  SourceFaviconProvider,
  useCardSourceContext,
} from "../index";

const sources = [
  { title: "Guide", sourceName: "Docs", url: "https://example.com/guide" },
  { title: "No url", sourceName: "Local" },
];

function Dump() {
  const all = useCardSourceContext();
  return createElement("div", null, JSON.stringify(all.map((s) => s.faviconUrl)));
}

describe("SourceFaviconProvider", () => {
  it("defaults to Google's favicon service", () => {
    render(
      createElement(
        CardSourceProvider,
        { sources },
        createElement(Dump),
      ),
    );
    expect(screen.getByText(/google\.com\/s2\/favicons\?sz=128&amp;domain=example\.com/)).toBeTruthy();
  });

  it("uses a supplied resolver instead", () => {
    render(
      createElement(
        SourceFaviconProvider,
        { resolver: (domain, url) => `/icon/${domain}${url.includes("?") ? "&" : "?"}from=resolver` },
        createElement(
          CardSourceProvider,
          { sources },
          createElement(Dump),
        ),
      ),
    );
    expect(screen.getByText("/icon/example.com?from=resolver")).toBeTruthy();
  });

  it("falls back to the globe icon when the resolver disables lookups", () => {
    render(
      createElement(
        SourceFaviconProvider,
        { resolver: null },
        createElement(
          CardSourceProvider,
          { sources },
          createElement(Dump),
        ),
      ),
    );
    expect(screen.getByText('["",""]')).toBeTruthy();
  });
});

describe("getFaviconUrl", () => {
  it("keeps its existing behavior", () => {
    expect(getFaviconUrl("https://example.com/guide")).toBe(
      "https://www.google.com/s2/favicons?sz=128&domain=example.com",
    );
    expect(getFaviconUrl(undefined)).toBe("");
    expect(getFaviconUrl("not a url")).toBe("");
  });
});
