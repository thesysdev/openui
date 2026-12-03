import { ChangeDetectionStrategy, Component, Input, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ElementNode } from "@openuidev/lang-core";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod/v4";
import { elementNode } from "../testing/components";
import type { OpenUiContextValue } from "./context";
import { createLibrary, defineComponent } from "./library";
import { OpenUiRenderNodeComponent } from "./render-node.component";

/** Shows a value outside Angular's inputs and signals: only a check of its view updates it. */
const outside = { text: "a", checks: 0 };

@Component({
  selector: "t-outside",
  template: `<b>{{ read() }}</b>`,
  // Default: every check of its host view checks it too
  changeDetection: ChangeDetectionStrategy.Default,
})
class OutsideComponent {
  @Input() props!: { label: string };
  protected read(): string {
    outside.checks++;
    return `${this.props.label}${outside.text}`;
  }
}

/** Throws from ngOnChanges while its props say so. */
@Component({
  selector: "t-throw-on-changes",
  template: `<u>ok</u>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class ThrowOnChangesComponent {
  @Input() props!: { boom: boolean };
  ngOnChanges(): void {
    if (this.props.boom) throw new Error("boom in ngOnChanges");
  }
}

const library = createLibrary({
  components: [
    defineComponent({
      name: "ThrowOnChanges",
      description: "throws in ngOnChanges",
      props: z.object({ boom: z.boolean() }),
      component: ThrowOnChangesComponent,
    }),
    defineComponent({
      name: "Outside",
      description: "reads a value outside Angular",
      props: z.object({ label: z.string() }),
      component: OutsideComponent,
    }),
  ],
  root: "Outside",
});

function element(label: string): ElementNode {
  return elementNode("Outside", { label });
}

/** The parts of a context the render node reads, with a revision to bump. */
function context() {
  const revision = signal<unknown>({});
  const errors = new Map<object, string>();
  const value = {
    library,
    revision: revision.asReadonly(),
    renderNode: (v: unknown) => v,
    setRenderError: (source: object, failure: { error: unknown } | null) =>
      failure ? errors.set(source, (failure.error as Error).message) : errors.delete(source),
  } as unknown as OpenUiContextValue;
  return { value, errors, bump: () => revision.set({}) };
}

@Component({
  selector: "t-host",
  imports: [OpenUiRenderNodeComponent],
  template: `<openui-render-node [value]="value()" [context]="context()" />`,
})
class HostComponent {
  readonly value = signal<unknown>(element("x"));
  readonly context = signal<OpenUiContextValue | null>(null);
}

describe("OpenUiRenderNodeComponent", () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    outside.text = "a";
    outside.checks = 0;
  });

  async function host() {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.autoDetectChanges();
    await fixture.whenStable();
    const settle = async () => {
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));
      await fixture.whenStable();
    };
    return {
      fixture,
      settle,
      text: () => fixture.nativeElement.textContent as string,
    };
  }

  it("follows a context input set late or swapped", async () => {
    const h = await host();
    expect(h.text()).toBe("");
    const first = context();
    h.fixture.componentInstance.context.set(first.value);
    await h.settle();
    expect(h.text()).toBe("xa");
    outside.text = "b";
    first.bump();
    await h.settle();
    expect(h.text()).toBe("xb");

    const second = context();
    h.fixture.componentInstance.context.set(second.value);
    await h.settle();
    outside.text = "c";
    second.bump();
    await h.settle();
    expect(h.text()).toBe("xc");
  });

  it("checks an element once when its value and the revision change together", async () => {
    const h = await host();
    const ctx = context();
    h.fixture.componentInstance.context.set(ctx.value);
    await h.settle();
    outside.checks = 0;
    h.fixture.componentInstance.value.set(element("y"));
    ctx.bump();
    await h.settle();
    expect(h.text()).toBe("ya");
    // Once by the update, once by the application tick; the refresh for the new revision
    // skips it (checking it again made 3)
    expect(outside.checks).toBe(2);
  });

  it("recovers a failed element only through a fresh instance, even when its props are the same", async () => {
    const h = await host();
    const ctx = context();
    const boom = { boom: true };
    const node = (statementId: string, props: { boom: boolean }): ElementNode =>
      elementNode("ThrowOnChanges", props, statementId);
    h.fixture.componentInstance.value.set(node("a", { boom: false }));
    h.fixture.componentInstance.context.set(ctx.value);
    await h.settle();
    expect(ctx.errors.size).toBe(0);
    h.fixture.componentInstance.value.set(node("a", boom));
    await h.settle();
    expect([...ctx.errors.values()]).toEqual([expect.stringContaining("boom in ngOnChanges")]);
    // Another element with the same props object: setInput would not run ngOnChanges again
    h.fixture.componentInstance.value.set(node("b", boom));
    await h.settle();
    expect([...ctx.errors.values()]).toEqual([expect.stringContaining("boom in ngOnChanges")]);
  });
});
