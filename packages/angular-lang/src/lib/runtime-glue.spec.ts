// The Angular glue over the lang-core renderer runtime: live initialState and toolProvider
// signals, and a new runtime for a new library.
import { Component, Input } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import type { OpenUIError } from "@openuidev/lang-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod/v4";
import { injectOpenUiContext } from "./context";
import { createLibrary, defineComponent } from "./library";
import { OpenUiRendererComponent } from "./renderer.component";

@Component({
  selector: "glue-field",
  standalone: true,
  template: `<p class="value">{{ read() }}</p>
    <button class="write" (click)="write()">Write</button>`,
})
class FieldComponent {
  @Input() props: { name: string } | null = null;
  @Input() renderNode: ((value: unknown) => unknown) | null = null;
  @Input() statementId: string | undefined = undefined;
  private readonly context = injectOpenUiContext();
  read(): string {
    return String(this.context.getFieldValue(undefined, this.props?.name ?? "") ?? "");
  }
  write(): void {
    this.context.setFieldValue(undefined, "Input", this.props!.name, "typed", true);
  }
}

@Component({
  selector: "glue-text",
  standalone: true,
  template: `<p class="text">{{ props?.text }}</p>`,
})
class TextComponent {
  @Input() props: { text: string } | null = null;
  @Input() renderNode: ((value: unknown) => unknown) | null = null;
  @Input() statementId: string | undefined = undefined;
}

const components = () => [
  defineComponent({
    name: "Field",
    description: "",
    props: z.object({ name: z.string() }),
    component: FieldComponent,
  }),
  defineComponent({
    name: "Text",
    description: "",
    props: z.object({ text: z.string() }),
    component: TextComponent,
  }),
];
const library = createLibrary({ components: components(), root: "Field" });

async function settle(fixture: ComponentFixture<OpenUiRendererComponent>) {
  for (let i = 0; i < 3; i++) {
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

function setup(response: string, inputs: Record<string, unknown> = {}) {
  const fixture = TestBed.createComponent(OpenUiRendererComponent);
  const states: Record<string, unknown>[] = [];
  const errors: OpenUIError[][] = [];
  const parseResults = vi.fn();
  fixture.componentInstance.stateUpdate.subscribe((s) => states.push(s));
  fixture.componentInstance.error.subscribe((e) => errors.push(e));
  fixture.componentInstance.parseResult.subscribe(parseResults);
  fixture.componentRef.setInput("library", library);
  fixture.componentRef.setInput("response", response);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  const text = (selector: string) =>
    (fixture.nativeElement.querySelector(selector) as HTMLElement | null)?.textContent ?? "";
  const write = () => (fixture.nativeElement.querySelector("button.write") as HTMLElement).click();
  return { fixture, states, errors, parseResults, text, write };
}

describe("renderer runtime glue", () => {
  beforeEach(async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [OpenUiRendererComponent],
    }).compileComponents();
  });
  afterEach(() => TestBed.resetTestingModule());

  it("keeps typed state when the app echoes each state update back as initialState", async () => {
    const view = setup('root = Field("d")');
    await settle(view.fixture);
    view.write();
    await settle(view.fixture);
    expect(view.text(".value")).toBe("typed");
    view.fixture.componentRef.setInput("initialState", { ...view.states.at(-1) });
    await settle(view.fixture);
    expect(view.text(".value")).toBe("typed");
    expect(view.parseResults).toHaveBeenCalledTimes(1);
  });

  it("switches to no tool provider and back without a toolProvider-is-null error", async () => {
    const fetch = vi.fn(async () => ({ v: "fetched" }));
    const view = setup('root = Text(q.v)\nq = Query("fetch", {}, {v: "none"})', {
      toolProvider: { fetch },
    });
    await settle(view.fixture);
    view.fixture.componentRef.setInput("toolProvider", null);
    await settle(view.fixture);
    view.fixture.componentRef.setInput("toolProvider", { fetch });
    await settle(view.fixture);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(view.text(".text")).toBe("fetched");
    const messages = view.errors.flat().map((e) => e.message);
    expect(messages.filter((m) => m.includes("toolProvider is null"))).toEqual([]);
  });

  it("a new library starts a new message: typed state resets", async () => {
    const view = setup('root = Field("d")');
    await settle(view.fixture);
    view.write();
    await settle(view.fixture);
    expect(view.text(".value")).toBe("typed");
    view.fixture.componentRef.setInput(
      "library",
      createLibrary({ components: components(), root: "Field" }),
    );
    await settle(view.fixture);
    expect(view.text(".value")).toBe("");
    expect(view.parseResults).toHaveBeenCalledTimes(2);
  });
});
