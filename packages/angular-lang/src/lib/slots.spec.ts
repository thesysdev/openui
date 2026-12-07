import { NgIf } from "@angular/common";
import { Component, Input, signal, type OnDestroy, type OnInit } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, describe, expect, it } from "vitest";
import { library, mount, settle } from "../testing/components";
import {
  OpenUiRendererContent,
  OpenUiRendererQueryError,
  OpenUiRendererQueryLoading,
  OpenUiRendererRetry,
  OpenUiSlotContent,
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
      >Failed
      <button openuiRendererRetry (click)="onRetryClick($event)">
        Retry
      </button></openui-renderer-query-error
    >
  </openui-renderer>`,
})
class Composed {
  skipRetry = false;
  onRetryClick(event: Event) {
    if (this.skipRetry) event.preventDefault();
  }
  readonly library = library;
  readonly tools = tools;
  readonly response =
    'data = Query("load", {}, {rows: []})\nroot = Stack([Text("rows " + @Count(data.rows))])';
}

@Component({
  selector: "t-hidden-content",
  imports: [OpenUiRendererComponent, OpenUiRendererContent],
  template: `<openui-renderer [library]="library" [response]="response">
    <openui-renderer-content [hideContent]="hide()" />
  </openui-renderer>`,
})
class HiddenContent {
  readonly library = library;
  readonly response = 'root = Stack([Text("kept")])';
  readonly hide = signal(true);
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
  imports: [
    OpenUiRendererComponent,
    OpenUiRendererContent,
    OpenUiRendererQueryError,
    OpenUiSlotContent,
    Counted,
  ],
  template: `<openui-renderer [library]="library" [response]="response" [toolProvider]="tools">
    <openui-renderer-content />
    <openui-renderer-query-error
      ><ng-template openuiSlotContent><t-counted /></ng-template
    ></openui-renderer-query-error>
  </openui-renderer>`,
})
class Lazy {
  readonly library = library;
  readonly tools = tools;
  readonly response = 'data = Query("load", {}, {rows: []})\nroot = Stack([Text("x")])';
}

// Lifecycle counts of projected (non-template) slot content
const lifecycleCounts: Record<string, { init: number; destroy: number }> = {};
@Component({ selector: "t-life", template: "<i>{{ name }}</i>" })
class Life implements OnInit, OnDestroy {
  @Input() name = "";
  ngOnInit(): void {
    (lifecycleCounts[this.name] ??= { init: 0, destroy: 0 }).init++;
  }
  ngOnDestroy(): void {
    (lifecycleCounts[this.name] ??= { init: 0, destroy: 0 }).destroy++;
  }
}

const pending: { resolve: (v: unknown) => void; reject: (e: unknown) => void }[] = [];
const program = (n: number) =>
  `data = Query("load", {n: ${n}}, {rows: []})\nroot = Stack([Text("rows " + @Count(data.rows))])`;

@Component({
  selector: "t-toggled",
  imports: [
    OpenUiRendererComponent,
    OpenUiRendererContent,
    OpenUiRendererQueryError,
    OpenUiRendererQueryLoading,
    OpenUiRendererRetry,
    Life,
  ],
  template: `<openui-renderer [library]="library" [response]="response()" [toolProvider]="tools">
    <openui-renderer-query-loading
      ><b class="loading"><t-life name="loading" /></b
    ></openui-renderer-query-loading>
    <openui-renderer-content />
    <openui-renderer-query-error
      ><b class="error"
        ><t-life name="error" /><button openuiRendererRetry>Retry</button></b
      ></openui-renderer-query-error
    >
  </openui-renderer>`,
})
class Toggled {
  readonly library = library;
  readonly tools = {
    load: () => new Promise((resolve, reject) => pending.push({ resolve, reject })),
  };
  readonly response = signal(program(1));
}

let failLoad!: (e: unknown) => void;
@Component({
  selector: "t-conditional",
  imports: [
    NgIf,
    OpenUiRendererComponent,
    OpenUiRendererContent,
    OpenUiRendererQueryError,
    OpenUiRendererQueryLoading,
    OpenUiRendererRetry,
  ],
  template: `<openui-renderer [library]="library" [response]="response" [toolProvider]="tools">
    <openui-renderer-query-loading
      >Loading
      @if (detail()) {
        <i>block</i>
      }
      <b *ngIf="detail()">star</b></openui-renderer-query-loading
    >
    <openui-renderer-content />
    <openui-renderer-query-error
      >Failed
      @if (detail()) {
        <i>block</i>
      }
      <b *ngIf="detail()">star</b>
      <button openuiRendererRetry>Retry</button></openui-renderer-query-error
    >
  </openui-renderer>`,
})
class Conditional {
  readonly library = library;
  readonly tools = { load: () => new Promise((_, reject) => (failLoad = reject)) };
  readonly response = program(1);
  readonly detail = signal(false);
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

  it("does not retry when the button's click handler calls preventDefault()", async () => {
    fail = true;
    calls = 0;
    const fixture = TestBed.createComponent(Composed);
    fixture.componentInstance.skipRetry = true;
    fixture.detectChanges();
    await settle(fixture);
    fixture.nativeElement.querySelector("button").click();
    await settle(fixture);
    expect(calls).toBe(1);
  });

  it("hides the content while hideContent is set, keeping it mounted", async () => {
    const fixture = TestBed.createComponent(HiddenContent);
    fixture.detectChanges();
    await settle(fixture);
    const content: HTMLElement = fixture.nativeElement.querySelector("[aria-busy]");
    const host: HTMLElement = fixture.nativeElement.querySelector("openui-renderer-content");
    expect(content.hidden).toBe(true);
    expect(host.hidden).toBe(false);
    expect(content.textContent).toContain("kept");
    fixture.componentInstance.hide.set(false);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector("[aria-busy]")).toBe(content);
    expect(content.hidden).toBe(false);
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

  it("styles the spinner and the default content from stylesheets, with no inline style attribute (strict CSP)", async () => {
    let resolve!: (v: unknown) => void;
    const m = await mount('data = Query("slow", {}, {})\nroot = Stack([Text("x")])', {
      tools: { slow: () => new Promise((r) => (resolve = r)) },
    });
    const root: HTMLElement = m.fixture.nativeElement;
    const spinner = root.querySelector('[role="status"]') as HTMLElement;
    // A policy without 'unsafe-inline' blocks style attributes in markup; the opacity binding
    // is set through element.style, which it allows
    expect(root.innerHTML).not.toMatch(/style="[^"]*(position|animation|transition)/);
    const style = getComputedStyle(spinner);
    expect(style.position).toBe("absolute");
    expect(style.borderRadius).toBe("50%");
    expect(getComputedStyle(root.querySelector("[aria-busy]")!).position).toBe("relative");
    resolve({});
    await settle(m.fixture);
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

  it("projects a slot's text and Retry button around an @if or *ngIf, condition false or true", async () => {
    const fixture = TestBed.createComponent(Conditional);
    const root: HTMLElement = fixture.nativeElement;
    const slot = (name: string) => root.querySelector(`openui-renderer-query-${name}`)!;
    // Whitespace-free text of the slot
    const shown = (name: string) => slot(name).textContent!.replace(/\s+/g, "");
    const step = async (act: () => void) => {
      act();
      fixture.detectChanges();
      await settle(fixture);
    };
    await step(() => {});
    expect(shown("loading")).toBe("Loading");
    await step(() => fixture.componentInstance.detail.set(true));
    expect(shown("loading")).toBe("Loadingblockstar");
    await step(() => fixture.componentInstance.detail.set(false));
    await step(() => failLoad(new Error("down")));
    expect(shown("error")).toBe("FailedRetry");
    expect(slot("error").querySelector("button")!.disabled).toBe(false);
    await step(() => fixture.componentInstance.detail.set(true));
    expect(shown("error")).toBe("FailedblockstarRetry");
  });

  it("shows projected slot content again on every toggle; it is created once, hidden or not", async () => {
    const fixture = TestBed.createComponent(Toggled);
    const root: HTMLElement = fixture.nativeElement;
    const shown = () => ({
      loading: root.querySelector(".loading i")?.textContent ?? null,
      error: root.querySelector(".error i")?.textContent ?? null,
    });
    const step = async (act: () => void) => {
      act();
      fixture.detectChanges();
      await settle(fixture);
    };
    await step(() => {});
    expect(shown()).toEqual({ loading: "loading", error: null });
    await step(() => pending.shift()!.resolve({ rows: [1] }));
    expect(shown()).toEqual({ loading: null, error: null });
    expect(root.textContent).toContain("rows 1");
    await step(() => fixture.componentInstance.response.set(program(2)));
    expect(shown()).toEqual({ loading: "loading", error: null });
    await step(() => pending.shift()!.reject(new Error("down")));
    expect(shown()).toEqual({ loading: null, error: "error" });
    // Retrying: loading feedback stays hidden while the failure shows
    await step(() => root.querySelector<HTMLButtonElement>(".error button")!.click());
    expect(shown()).toEqual({ loading: null, error: "error" });
    await step(() => pending.shift()!.resolve({ rows: [1, 2] }));
    expect(shown()).toEqual({ loading: null, error: null });
    expect(root.textContent).toContain("rows 2");
    await step(() => fixture.componentInstance.response.set(program(3)));
    expect(shown()).toEqual({ loading: "loading", error: null });
    await step(() => pending.shift()!.reject(new Error("down")));
    expect(shown()).toEqual({ loading: null, error: "error" });
    // Projected content is created by the host with the Renderer, the error slot's too before
    // any failure, and kept while hidden (use an <ng-template openuiSlotContent> to create it only while shown)
    expect(lifecycleCounts).toEqual({
      loading: { init: 1, destroy: 0 },
      error: { init: 1, destroy: 0 },
    });
  });
});
