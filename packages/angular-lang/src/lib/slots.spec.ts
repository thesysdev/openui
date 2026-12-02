import { Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, describe, expect, it } from "vitest";
import { library, mount, settle } from "../testing/components";
import {
  OpenUiRendererContent,
  OpenUiRendererQueryError,
  OpenUiRendererQueryLoading,
  OpenUiRendererRetry,
} from "./renderer-slots";
import { OpenUiRendererComponent } from "./renderer.component";

let fail = true;
let calls = 0;
const tools = {
  load: async () => {
    calls++;
    if (fail) throw new Error("down");
    return { rows: [1] };
  },
};

@Component({
  selector: "t-composed",
  imports: [
    OpenUiRendererComponent,
    OpenUiRendererContent,
    OpenUiRendererQueryError,
    OpenUiRendererQueryLoading,
    OpenUiRendererRetry,
  ],
  template: `<openui-renderer [library]="library" [response]="response" [toolProvider]="tools">
    <openui-renderer-query-loading><em>loading</em></openui-renderer-query-loading>
    <openui-renderer-content />
    <openui-renderer-query-error
      >Failed <button openuiRendererRetry>Retry</button></openui-renderer-query-error
    >
  </openui-renderer>`,
})
class Composed {
  readonly library = library;
  readonly tools = tools;
  readonly response =
    'data = Query("load", {}, {rows: []})\nroot = Stack([Text("rows " + @Count(data.rows))])';
}

let constructed = 0;
@Component({ selector: "t-counted", template: "<i>counted</i>" })
class Counted {
  constructor() {
    constructed++;
  }
}

@Component({
  selector: "t-lazy",
  imports: [OpenUiRendererComponent, OpenUiRendererContent, OpenUiRendererQueryError, Counted],
  template: `<openui-renderer [library]="library" [response]="response" [toolProvider]="tools">
    <openui-renderer-content />
    <openui-renderer-query-error
      ><ng-template><t-counted /></ng-template
    ></openui-renderer-query-error>
  </openui-renderer>`,
})
class Lazy {
  readonly library = library;
  readonly tools = tools;
  readonly response = 'data = Query("load", {}, {rows: []})\nroot = Stack([Text("x")])';
}

describe("Renderer slots", () => {
  afterEach(() => TestBed.resetTestingModule());

  it("hides content while queries fail and retries them", async () => {
    fail = true;
    calls = 0;
    const fixture = TestBed.createComponent(Composed);
    fixture.detectChanges();
    await settle(fixture);
    const content: HTMLElement = fixture.nativeElement.querySelector("[aria-busy]");
    const retry: HTMLButtonElement = fixture.nativeElement.querySelector("button");
    expect(content.hidden).toBe(true);
    expect(retry.disabled).toBe(false);
    expect(retry.type).toBe("button");
    fail = false;
    retry.click();
    await settle(fixture);
    expect(calls).toBe(2);
    expect(content.hidden).toBe(false);
    expect(fixture.nativeElement.textContent).toContain("rows 1");
    expect(fixture.nativeElement.querySelector("button")).toBeNull();
  });

  it("dims the default content and shows the spinner while loading", async () => {
    let resolve!: (v: unknown) => void;
    const m = await mount('data = Query("slow", {}, {})\nroot = Stack([Text("x")])', {
      tools: { slow: () => new Promise((r) => (resolve = r)) },
    });
    const busy: HTMLElement = m.fixture.nativeElement.querySelector("[aria-busy]");
    expect(busy.getAttribute("aria-busy")).toBe("true");
    expect(m.fixture.nativeElement.querySelector('[role="status"]')).not.toBeNull();
    expect((busy.lastElementChild as HTMLElement).style.opacity).toBe("0.7");
    resolve({});
    await settle(m.fixture);
    expect(busy.getAttribute("aria-busy")).toBe("false");
    expect(m.fixture.nativeElement.querySelector('[role="status"]')).toBeNull();
  });

  it("creates a slot's template content only while the slot shows", async () => {
    constructed = 0;
    fail = false;
    const ok = TestBed.createComponent(Lazy);
    ok.detectChanges();
    await settle(ok);
    expect(constructed).toBe(0);
    expect(ok.nativeElement.textContent).not.toContain("counted");
    fail = true;
    const failing = TestBed.createComponent(Lazy);
    failing.detectChanges();
    await settle(failing);
    expect(constructed).toBe(1);
    expect(failing.nativeElement.textContent).toContain("counted");
  });
});
