import { createParser } from "@openuidev/react-lang";
import { describe, expect, it } from "vitest";
import { openuiChatLibrary } from "../openuiChatLibrary";

// thesysdev/openui#1590, #1634: the optional id/alt used to come before a required prop.
describe("OverviewCardItem and ImageText put required props first", () => {
  const spec = openuiChatLibrary.toSpec();
  const parser = createParser(openuiChatLibrary.toJSONSchema());

  it("has the new signatures", () => {
    expect(spec.components.OverviewCardItem?.signature).toMatch(
      /^OverviewCardItem\(top: IconText \| ImageText \| Text, bottom\?: MetricIndicatorInline, id\?: string\)/,
    );
    expect(spec.components.ImageText?.signature).toMatch(
      /^ImageText\(src: string, title: string, alt\?: string, subtitle\?: string,/,
    );
  });

  it("parses an OverviewCardItem without an id", () => {
    const result = parser.parse(
      'root = OverviewCardItem(IconText(Icon("cpu"), "info", "m", "Total Tokens"), MetricIndicatorInline("42"))',
    );
    expect(result.meta.errors).toEqual([]);
    expect(result.root?.props.id).toBeUndefined();
  });

  it("parses an ImageText with alt null or left out", () => {
    const result = parser.parse(
      'root = ImageText("https://example.com/a.png", "Jane Doe", null, "Engineer")',
    );
    expect(result.meta.errors).toEqual([]);
    expect(result.root?.props).toMatchObject({ title: "Jane Doe", subtitle: "Engineer" });
    expect(
      parser.parse('root = ImageText("https://example.com/a.png", "Jane Doe")').root?.props,
    ).toMatchObject({
      title: "Jane Doe",
    });
  });
});
