import { Component, Input, type EventEmitter } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, expectTypeOf, it } from "vitest";
import { z } from "zod/v4";
import {
  defineAction,
  type ActionEvent,
  type OpenUiRendererProps,
  type RendererProps,
} from "../public-api";
import { injectOpenUiContext } from "./context";
import { createLibrary, defineComponent, type Library } from "./library";
import { OpenUiRenderNodeComponent } from "./render-node.component";
import { OpenUiRendererComponent } from "./renderer.component";

@Component({
  selector: "test-title",
  standalone: true,
  template: `<p class="title">{{ props?.text }}</p>`,
})
class TestTitleComponent {
  @Input() props: { text: string } | null = null;
  @Input() renderNode: ((value: unknown) => unknown) | null = null;
  @Input() statementId: string | undefined = undefined;
}

@Component({
  selector: "test-stack",
  standalone: true,
  imports: [OpenUiRenderNodeComponent],
  template: `
    <section class="stack">
      <openui-render-node
        [value]="renderNode ? renderNode(props?.children) : props?.children"
        [library]="context.library"
        [context]="context"
      />
    </section>
  `,
})
class TestStackComponent {
  @Input() props: { children: unknown[] } | null = null;
  @Input() renderNode: ((value: unknown) => unknown) | null = null;
  @Input() statementId: string | undefined = undefined;
  protected readonly context = injectOpenUiContext();
}

describe("OpenUiRendererComponent", () => {
  beforeEach(async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [OpenUiRendererComponent],
    }).compileComponents();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it("renders a simple root component from OpenUI source", async () => {
    const Title = defineComponent({
      name: "Title",
      description: "Simple title text",
      props: z.object({
        text: z.string(),
      }),
      component: TestTitleComponent,
    });

    const library = createLibrary({
      components: [Title],
      root: "Title",
    });

    const fixture = TestBed.createComponent(OpenUiRendererComponent);
    fixture.componentRef.setInput("library", library);
    fixture.componentRef.setInput("response", 'root = Title("Hello Angular")');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain("Hello Angular");
  });

  it("renders nothing while [library] is null (lib$ | async), then the response once it arrives", async () => {
    const Title = defineComponent({
      name: "Title",
      description: "Simple title text",
      props: z.object({ text: z.string() }),
      component: TestTitleComponent,
    });
    const library = createLibrary({ components: [Title], root: "Title" });

    const fixture = TestBed.createComponent(OpenUiRendererComponent);
    fixture.componentRef.setInput("library", null);
    fixture.componentRef.setInput("response", 'root = Title("Hello Angular")');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent.trim()).toBe("");

    fixture.componentRef.setInput("library", library);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain("Hello Angular");
  });

  it("renders nested component references through openui-render-node", async () => {
    const Title = defineComponent({
      name: "Title",
      description: "Simple title text",
      props: z.object({
        text: z.string(),
      }),
      component: TestTitleComponent,
    });

    const Stack = defineComponent({
      name: "Stack",
      description: "Vertical layout",
      props: z.object({
        children: z.array(z.union([Title.ref])),
      }),
      component: TestStackComponent,
    });

    const library = createLibrary({
      components: [Title, Stack],
      root: "Stack",
    });

    const fixture = TestBed.createComponent(OpenUiRendererComponent);
    fixture.componentRef.setInput("library", library);
    fixture.componentRef.setInput(
      "response",
      'root = Stack([title1])\ntitle1 = Title("Nested content")',
    );
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain("Nested content");
  });

  it("emits structured parser errors for invalid source", async () => {
    const Title = defineComponent({
      name: "Title",
      description: "Simple title text",
      props: z.object({
        text: z.string(),
      }),
      component: TestTitleComponent,
    });

    const library = createLibrary({
      components: [Title],
      root: "Title",
    });

    const fixture = TestBed.createComponent(OpenUiRendererComponent);
    const receivedErrors: Array<{ code: string; message: string }> = [];
    const receivedResults: Array<unknown> = [];

    fixture.componentInstance.error.subscribe((errors) => {
      receivedErrors.push(...errors.map((error) => ({ code: error.code, message: error.message })));
    });

    fixture.componentInstance.parseResult.subscribe((result) => {
      receivedResults.push(result);
    });

    fixture.componentRef.setInput("library", library);
    fixture.componentRef.setInput("response", 'root = Ghost("missing")');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(receivedResults.some((result) => result !== null && typeof result === "object")).toBe(
      true,
    );
    expect(receivedErrors.some((error) => error.code === "unknown-component")).toBe(true);
  });
});

describe("RendererProps", () => {
  it("is exported and describes the renderer inputs", () => {
    expectTypeOf<RendererProps>().toEqualTypeOf<OpenUiRendererProps>();
    type Input<K extends keyof OpenUiRendererComponent> = Exclude<
      OpenUiRendererComponent[K],
      undefined
    >;
    type Prop<K extends keyof RendererProps> = Exclude<RendererProps[K], undefined>;
    expectTypeOf<Prop<"response">>().toEqualTypeOf<Input<"response">>();
    expectTypeOf<Prop<"library">>().toEqualTypeOf<Input<"library">>();
    expectTypeOf<Prop<"isStreaming">>().toEqualTypeOf<Input<"isStreaming">>();
    expectTypeOf<Prop<"initialState">>().toEqualTypeOf<Input<"initialState">>();
    expectTypeOf<Prop<"toolProvider">>().toEqualTypeOf<Input<"toolProvider">>();
    expectTypeOf<Prop<"queryLoader">>().toEqualTypeOf<Input<"queryLoader">>();
  });
});

describe("(action)", () => {
  it("types its events from the library's actions", () => {
    const copy = defineAction({
      name: "CopyToClipboard",
      description: "Copies text to the clipboard",
      params: z.object({ text: z.string(), format: z.string().default("plain") }),
    });
    const withActions = createLibrary({ components: [], actions: [copy] });
    type Event<L extends Library> =
      OpenUiRendererComponent<L>["action"] extends EventEmitter<infer E> ? E : never;
    const onAction = (e: Event<typeof withActions>) => {
      if (e.type === "CopyToClipboard")
        expectTypeOf(e.params).toEqualTypeOf<{ text: string; format: string }>();
      // @ts-expect-error typo in the action name
      else if (e.type === "CopyToClipbord") return;
    };
    expect(onAction).toBeTypeOf("function");
    expectTypeOf<
      Parameters<NonNullable<RendererProps<typeof withActions>["onAction"]>>[0]
    >().toEqualTypeOf<Event<typeof withActions>>();
    const plain = createLibrary({ components: [] });
    expectTypeOf<Event<typeof plain>>().toEqualTypeOf<ActionEvent>();
    expectTypeOf<OpenUiRendererComponent["action"]>().toEqualTypeOf<EventEmitter<ActionEvent>>();
  });
});
