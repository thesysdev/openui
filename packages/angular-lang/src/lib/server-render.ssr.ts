// Runs alone (vitest.ssr.config.ts): the browser testing platform of the other specs would
// claim Angular's DOM adapter first.
// Server render smoke test: only derive and evaluate run. State is initialized after mount,
// as in react-lang, so declared defaults are not in the server HTML; no tool is called, no query
// is scheduled and nothing is left running.
import "@angular/compiler";
import { ChangeDetectionStrategy, Component, provideZonelessChangeDetection } from "@angular/core";
import { bootstrapApplication, type BootstrapContext } from "@angular/platform-browser";
import { provideServerRendering, renderApplication } from "@angular/platform-server";
import type { OpenUIError, ParseResult } from "@openuidev/lang-core";
import { describe, expect, it } from "vitest";
import { library } from "../testing/components";
import { OpenUiRendererComponent } from "./renderer.component";

const calls: string[] = [];
const tools = {
  rows: async () => {
    calls.push("rows");
    return [{ name: "x" }];
  },
};

@Component({
  selector: "ssr-root",
  imports: [OpenUiRendererComponent],
  template: `<openui-renderer
    [response]="program"
    [isStreaming]="false"
    [library]="library"
    [toolProvider]="tools"
  />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class SsrRoot {
  protected readonly library = library;
  protected readonly tools = tools;
  protected readonly program = [
    '$name = "Ada"',
    'data = Query("rows", {}, [], 5)',
    'root = Stack([Text("Hi " + $name), Text("Mail " + $mail), Text("Rows " + data.length)])',
    '$mail = "ada@example.com"',
  ].join("\n");
}

describe("server render", () => {
  it("renders the tree with no tool call and nothing left running", async () => {
    const html = await renderApplication(
      (context: BootstrapContext) =>
        bootstrapApplication(
          SsrRoot,
          { providers: [provideZonelessChangeDetection(), provideServerRendering()] },
          context,
        ),
      { document: "<html><body><ssr-root></ssr-root></body></html>", url: "/" },
    );
    expect(html).toContain("<p>Hi </p>");
    // The query is evaluated but never fetched
    expect(html).toContain("<p>Rows </p>");
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(calls).toEqual([]);
  });

  it("emits (parseResult) and (error) once, as 0.4 did from ngOnChanges", async () => {
    const parseResults: Array<ParseResult | null> = [];
    const errors: OpenUIError[][] = [];

    @Component({
      selector: "ssr-root",
      imports: [OpenUiRendererComponent],
      template: `<openui-renderer
        [response]="program"
        [isStreaming]="false"
        [library]="library"
        (parseResult)="parseResults.push($event)"
        (error)="errors.push($event)"
      />`,
      changeDetection: ChangeDetectionStrategy.OnPush,
    })
    class ReportingRoot {
      protected readonly library = library;
      protected readonly program = 'root = Stack([Text("hi"), Nope("x")])';
      protected readonly parseResults = parseResults;
      protected readonly errors = errors;
    }

    const html = await renderApplication(
      (context: BootstrapContext) =>
        bootstrapApplication(
          ReportingRoot,
          { providers: [provideZonelessChangeDetection(), provideServerRendering()] },
          context,
        ),
      { document: "<html><body><ssr-root></ssr-root></body></html>", url: "/" },
    );
    expect(html).toContain("hi");
    expect(parseResults).toHaveLength(1);
    expect(parseResults[0]?.root?.typeName).toBe("Stack");
    expect(errors).toHaveLength(1);
    expect(errors[0]?.map((e) => e.code)).toContain("unknown-component");
  });
});
