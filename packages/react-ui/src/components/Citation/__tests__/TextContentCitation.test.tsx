import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CardSourceProvider } from "../../Sources/SourceContext";
import { TextContentCitation } from "../TextContentCitation";

const span = (indices: string, text: string) =>
  renderToStaticMarkup(
    <CardSourceProvider
      sources={[{ title: "Q3 report", sourceName: "acme.com", url: "https://acme.com/q3" }]}
    >
      <TextContentCitation
        node={{
          properties: { "data-component-type": "citation", "data-citation-indices": indices },
        }}
      >
        {text}
      </TextContentCitation>
    </CardSourceProvider>,
  );

describe("TextContentCitation", () => {
  it("keeps the original text when a citation number has no source", () => {
    expect(span("2", "[2] ")).toContain("[2] ");
  });
});
