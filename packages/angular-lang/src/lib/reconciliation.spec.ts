import { ApplicationRef, Component, Input, OnDestroy, ViewContainerRef } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ElementNode } from "@openuidev/lang-core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod/v4";
import { elementNode } from "../testing/components";
import { injectOpenUiContext } from "./context";
import { createLibrary, defineComponent } from "./library";
import { OpenUiRenderNodeComponent } from "./render-node.component";
import { OpenUiRendererComponent } from "./renderer.component";

@Component({
  selector: "identity-input",
  standalone: true,
  template: `<input [value]="props?.value ?? ''" (input)="onInput($event)" />
    <span class="edits">{{ edits }}</span>`,
})
class IdentityInput implements OnDestroy {
  static destroyed = 0;
  @Input() props: { value: string } | null = null;
  @Input() renderNode: ((value: unknown) => unknown) | null = null;
  @Input() statementId: string | undefined = undefined;
  readonly context = injectOpenUiContext();
  edits = 0;

  onInput(event: Event): void {
    this.edits++;
    this.context.setFieldValue(
      undefined,
      "Input",
      "$name",
      (event.target as HTMLInputElement).value,
      false,
    );
  }

  ngOnDestroy(): void {
    IdentityInput.destroyed++;
  }
}

@Component({
  selector: "identity-stack",
  standalone: true,
  imports: [OpenUiRenderNodeComponent],
  template: `<openui-render-node
    [value]="props?.children"
    [library]="context.library"
    [context]="context"
  />`,
})
class IdentityStack {
  @Input() props: { children: unknown[] } | null = null;
  @Input() renderNode: ((value: unknown) => unknown) | null = null;
  @Input() statementId: string | undefined = undefined;
  readonly context = injectOpenUiContext();
}

const InputDefinition = defineComponent({
  name: "Input",
  description: "Editable state binding",
  props: z.object({ value: z.string() }),
  component: IdentityInput,
});
const StackDefinition = defineComponent({
  name: "Stack",
  description: "Nested input container",
  props: z.object({ children: z.array(InputDefinition.ref) }),
  component: IdentityStack,
});
const OtherInputDefinition = defineComponent({
  name: "OtherInput",
  description: "Another component rendered by the same class",
  props: z.object({ value: z.string() }),
  component: IdentityInput,
});
const library = createLibrary({
  components: [InputDefinition, OtherInputDefinition, StackDefinition],
});

function node(statementId: string | undefined, value: string, typeName = "Input"): ElementNode {
  return elementNode(typeName, { value }, statementId);
}

function directRenderer(value: unknown) {
  const owner = TestBed.createComponent(OpenUiRendererComponent);
  owner.componentRef.setInput("library", library);
  owner.detectChanges();
  const context = owner.componentInstance.context;
  const fixture = TestBed.createComponent(OpenUiRenderNodeComponent);
  fixture.componentRef.setInput("library", library);
  fixture.componentRef.setInput("context", context);
  fixture.componentRef.setInput("value", value);
  fixture.detectChanges();
  return { fixture, context };
}

describe("Angular node reconciliation", () => {
  beforeEach(async () => {
    TestBed.resetTestingModule();
    IdentityInput.destroyed = 0;
    await TestBed.configureTestingModule({
      imports: [OpenUiRendererComponent, OpenUiRenderNodeComponent],
    }).compileComponents();
  });
  afterEach(() => TestBed.resetTestingModule());

  it.each([
    "root = Input($name)",
    "field = Input($name)\nroot = Stack([field])",
    "root = Stack([Input($name)])",
  ])("keeps focus and local state over consecutive keystrokes: %s", async (response) => {
    const fixture = TestBed.createComponent(OpenUiRendererComponent);
    fixture.componentRef.setInput("library", library);
    fixture.componentRef.setInput("initialState", { $name: "" });
    fixture.componentRef.setInput("response", response);
    fixture.detectChanges();
    await fixture.whenStable();
    const input = fixture.nativeElement.querySelector("input") as HTMLInputElement;
    expect(input).not.toBeNull();
    input.focus();
    for (const value of ["a", "ab", "abc"]) {
      input.value = value;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      fixture.detectChanges();
      await fixture.whenStable();
      expect(fixture.nativeElement.querySelector("input")).toBe(input);
      expect(input.isConnected).toBe(true);
      expect(document.activeElement).toBe(input);
      expect(fixture.componentInstance.context.getFieldValue(undefined, "$name")).toBe(value);
    }
    expect(fixture.nativeElement.querySelector(".edits").textContent).toBe("3");
    expect(IdentityInput.destroyed).toBe(0);
  });

  it("a new library renders new instances, as react-lang's remount does", async () => {
    const fixture = TestBed.createComponent(OpenUiRendererComponent);
    fixture.componentRef.setInput("library", library);
    fixture.componentRef.setInput("response", 'root = Input("a")');
    fixture.detectChanges();
    await fixture.whenStable();
    const input = fixture.nativeElement.querySelector("input") as HTMLInputElement;
    fixture.componentRef.setInput(
      "library",
      createLibrary({ components: [InputDefinition, OtherInputDefinition, StackDefinition] }),
    );
    fixture.detectChanges();
    await fixture.whenStable();
    expect(IdentityInput.destroyed).toBe(1);
    const next = fixture.nativeElement.querySelector("input") as HTMLInputElement;
    expect(next).not.toBe(input);
    expect(next.value).toBe("a");
  });

  it("updates streamed props without replacing the component", async () => {
    const fixture = TestBed.createComponent(OpenUiRendererComponent);
    fixture.componentRef.setInput("library", library);
    fixture.componentRef.setInput("isStreaming", true);
    fixture.componentRef.setInput("response", 'root = Input("a")');
    fixture.detectChanges();
    await fixture.whenStable();
    const input = fixture.nativeElement.querySelector("input") as HTMLInputElement;
    input.focus();
    fixture.componentRef.setInput("response", 'root = Input("abc")');
    fixture.componentRef.setInput("isStreaming", false);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector("input")).toBe(input);
    expect(input.value).toBe("abc");
    expect(document.activeElement).toBe(input);
  });

  it("keys elements by statement id like 0.4, so a moved statement keeps its instance", () => {
    const { fixture } = directRenderer([node("a", "a"), node("b", "b")]);
    const [first, second] = Array.from(fixture.nativeElement.querySelectorAll("input"));
    fixture.componentRef.setInput("value", [node("b", "B"), node("c", "c"), node("a", "A")]);
    fixture.detectChanges();
    const inputs = fixture.nativeElement.querySelectorAll("input");
    expect(inputs[0]).toBe(second);
    expect(inputs[2]).toBe(first);
    expect(inputs[0].value).toBe("B");
    expect(inputs[2].value).toBe("A");
    expect(IdentityInput.destroyed).toBe(0);
    fixture.componentRef.setInput("value", [node("b", "B")]);
    fixture.detectChanges();
    expect(IdentityInput.destroyed).toBe(2);
    fixture.destroy();
    expect(IdentityInput.destroyed).toBe(3);
    expect(TestBed.inject(ApplicationRef).viewCount).toBe(0);
  });

  it("keeps a typed input when a statement streams in above it", async () => {
    const fixture = TestBed.createComponent(OpenUiRendererComponent);
    fixture.componentRef.setInput("library", library);
    fixture.componentRef.setInput("isStreaming", true);
    fixture.componentRef.setInput("response", 'root = Stack([field])\nfield = Input("x")');
    fixture.detectChanges();
    await fixture.whenStable();
    const input = fixture.nativeElement.querySelector("input") as HTMLInputElement;
    input.value = "typed";
    fixture.componentRef.setInput(
      "response",
      'root = Stack([note, field])\nnote = Input("n")\nfield = Input("x")',
    );
    fixture.detectChanges();
    await fixture.whenStable();
    const inputs = fixture.nativeElement.querySelectorAll("input");
    expect(inputs).toHaveLength(2);
    expect(inputs[1]).toBe(input);
    expect(input.value).toBe("typed");
    expect(inputs[0].value).toBe("n");
    expect(IdentityInput.destroyed).toBe(0);
  });

  it("keeps duplicate references distinct and updates text/null/array values", () => {
    const { fixture } = directRenderer(["before", [node("same", "a"), node("same", "b")], null]);
    const before = fixture.nativeElement.firstChild;
    const inputs = Array.from(fixture.nativeElement.querySelectorAll("input"));
    expect(inputs[0]).not.toBe(inputs[1]);
    fixture.componentRef.setInput("value", [
      "after",
      [node("same", "A"), node("same", "B")],
      false,
    ]);
    fixture.detectChanges();
    expect(fixture.nativeElement.firstChild).toBe(before);
    expect(before.textContent).toBe("after");
    expect(Array.from(fixture.nativeElement.querySelectorAll("input"))).toEqual(inputs);
    expect(fixture.nativeElement.textContent).toContain("false");
    fixture.componentRef.setInput("value", null);
    fixture.detectChanges();
    // Only the container's anchor comments stay (ViewContainerRef design)
    const rendered = [...fixture.nativeElement.childNodes].filter(
      (n: Node) => n.nodeType !== Node.COMMENT_NODE,
    );
    expect(rendered.length).toBe(0);
    expect(IdentityInput.destroyed).toBe(2);
  });

  it("recreates components when their injected context or definition changes", () => {
    const { fixture, context } = directRenderer(node("a", "a"));
    const original = fixture.nativeElement.querySelector("input");
    fixture.componentRef.setInput("context", { ...context });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector("input")).not.toBe(original);
    expect(IdentityInput.destroyed).toBe(1);
    fixture.componentRef.setInput("value", {
      ...node("a", ""),
      typeName: "Stack",
      props: { children: [] },
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector("input")).toBeNull();
    expect(IdentityInput.destroyed).toBe(2);
  });

  it("replaces the instance when a component of another type with the same class takes its key", () => {
    const { fixture } = directRenderer([node("a", "x")]);
    const input = fixture.nativeElement.querySelector("input") as HTMLInputElement;
    input.value = "typed";
    input.dispatchEvent(new Event("input"));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector(".edits").textContent).toBe("1");
    fixture.componentRef.setInput("value", [node("a", "x", "OtherInput")]);
    fixture.detectChanges();
    expect(IdentityInput.destroyed).toBe(1);
    expect(fixture.nativeElement.querySelector(".edits").textContent).toBe("0");
  });

  it("places a long list in linear time", () => {
    // Prepending one item to n items: count the work instead of timing it. Every view lookup
    // (viewOf) and every container scan (indexOf) is counted; placement that rescans the earlier
    // entries for each item, as in 0.4, makes the lookups grow with n squared.
    const work = (n: number) => {
      const items = Array.from({ length: n }, (_, i) => node(`s${i}`, String(i)));
      const { fixture } = directRenderer(items);
      const component = fixture.componentInstance as unknown as {
        slot: ViewContainerRef;
        viewOf: (entry: unknown) => unknown;
      };
      const counts = { lookups: 0, scans: 0, moves: 0 };
      const viewOf = component.viewOf.bind(component);
      component.viewOf = (entry) => (counts.lookups++, viewOf(entry));
      const slot = component.slot;
      const indexOf = slot.indexOf.bind(slot);
      const move = slot.move.bind(slot);
      slot.indexOf = (view) => (counts.scans++, indexOf(view));
      slot.move = (view, index) => (counts.moves++, move(view, index));
      fixture.componentRef.setInput("value", [node("new", "new"), ...items]);
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelectorAll("input")).toHaveLength(n + 1);
      expect(fixture.nativeElement.querySelector("input").value).toBe("new");
      return counts;
    };
    const small = work(100);
    const large = work(1000);
    // Kept views stay where they are; the new view is created in place
    expect(small.moves).toBe(0);
    expect(large.moves).toBe(0);
    // Container scans do not depend on the list length
    expect(large.scans).toBe(small.scans);
    // Lookups grow with the list, not with its square (10x the items: at most about 10x the work)
    expect(large.lookups).toBeLessThanOrEqual(10 * small.lookups + 10);
  });
});
