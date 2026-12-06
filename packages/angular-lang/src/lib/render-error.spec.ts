import { Component, Input } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { OpenUIError } from "@openuidev/lang-core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod/v4";
import { injectOpenUiContext } from "./context";
import { createLibrary, defineComponent } from "./library";
import { OpenUiRenderNodeComponent } from "./render-node.component";
import { OpenUiRendererComponent } from "./renderer.component";

@Component({
  selector: "maybe-crash",
  standalone: true,
  template: `<p class="content">{{ displayText() }}</p>`,
})
class MaybeCrashComponent {
  @Input() props: { text: string; crash?: boolean } | null = null;
  @Input() renderNode: ((value: unknown) => unknown) | null = null;
  @Input() statementId: string | undefined = undefined;

  displayText(): string {
    if (this.props?.crash) {
      throw new Error("boom");
    }
    return this.props?.text ?? "";
  }
}

/** What makes FlakyComponent throw: set from outside, so the element's props stay the same. */
const flaky = { fail: false };

@Component({
  selector: "flaky-item",
  standalone: true,
  template: `<b class="flaky">ok</b>`,
})
class FlakyComponent {
  @Input() props: Record<string, never> | null = null;

  constructor() {
    if (flaky.fail) throw new Error("not ready");
  }
}

@Component({
  selector: "plain-text",
  standalone: true,
  template: `<p>{{ props?.text }}</p>`,
})
class PlainTextComponent {
  @Input() props: { text: string } | null = null;
}

@Component({
  selector: "plain-stack",
  standalone: true,
  imports: [OpenUiRenderNodeComponent],
  template: `<openui-render-node
    [value]="props?.children"
    [library]="context.library"
    [context]="context"
  />`,
})
class PlainStackComponent {
  @Input() props: { children: unknown[] } | null = null;
  readonly context = injectOpenUiContext();
}

describe("OpenUiRendererComponent render error handling", () => {
  beforeEach(async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [OpenUiRendererComponent],
    }).compileComponents();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it("reports structured render errors, preserves the last good render, and recovers cleanly", async () => {
    const MaybeCrash = defineComponent({
      name: "MaybeCrash",
      description: "Renders text unless crash is enabled",
      props: z.object({
        text: z.string(),
        crash: z.boolean().optional(),
      }),
      component: MaybeCrashComponent,
    });

    const library = createLibrary({
      components: [MaybeCrash],
      root: "MaybeCrash",
    });

    const fixture = TestBed.createComponent(OpenUiRendererComponent);
    const receivedErrors: OpenUIError[][] = [];
    fixture.componentInstance.error.subscribe((errors) => {
      receivedErrors.push(errors);
    });

    fixture.componentRef.setInput("library", library);
    fixture.componentRef.setInput("response", 'root = MaybeCrash("still here", false)');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain("still here");
    expect(receivedErrors.at(-1)).toEqual([]);

    fixture.componentRef.setInput(
      "response",
      'root = MaybeCrash("must not replace good text", true)',
    );
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain("still here");
    expect(fixture.nativeElement.textContent).not.toContain("must not replace good text");
    // The failed instance is discarded; a fresh one renders the last good element
    expect(fixture.nativeElement.querySelector(".content")?.textContent).toBe("still here");
    expect(receivedErrors.at(-1)).toEqual([
      expect.objectContaining({
        source: "runtime",
        code: "render-error",
        component: "MaybeCrash",
        message: expect.stringContaining("boom"),
      }),
    ]);

    fixture.componentRef.setInput("response", 'root = MaybeCrash("recovered", false)');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain("recovered");
    expect(receivedErrors.at(-1)).toEqual([]);
  });

  it("retries a failed element on the next response, though the element itself is unchanged", async () => {
    const library = createLibrary({
      components: [
        defineComponent({
          name: "Stack",
          description: "Children in a column",
          props: z.object({ children: z.array(z.any()) }),
          component: PlainStackComponent,
        }),
        defineComponent({
          name: "Text",
          description: "Text",
          props: z.object({ text: z.string() }),
          component: PlainTextComponent,
        }),
        defineComponent({
          name: "Flaky",
          description: "Throws until its data is ready",
          props: z.object({}),
          component: FlakyComponent,
        }),
      ],
      root: "Stack",
    });

    const fixture = TestBed.createComponent(OpenUiRendererComponent);
    const receivedErrors: OpenUIError[][] = [];
    fixture.componentInstance.error.subscribe((errors) => {
      receivedErrors.push(errors);
    });
    const render = async (response: string) => {
      fixture.componentRef.setInput("response", response);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };

    flaky.fail = true;
    fixture.componentRef.setInput("library", library);
    await render('root = Stack([Text("one"), Flaky(), Text("two")])');

    expect(fixture.nativeElement.textContent).toBe("onetwo");
    expect(receivedErrors.at(-1)).toEqual([
      expect.objectContaining({ code: "render-error", component: "Flaky" }),
    ]);

    flaky.fail = false;
    await render('root = Stack([Text("one"), Flaky(), Text("three")])');

    expect(fixture.nativeElement.textContent).toBe("oneokthree");
    expect(receivedErrors.at(-1)).toEqual([]);
  });
});
