// 0.4's documented pattern: the deprecated setDefaultValue called from ngOnChanges with the
// context's streaming flag. In 1.3 an element is not re-rendered when streaming ends (its props
// keep their identity), so ngOnChanges does not run again; the call skipped while streaming
// writes its default once streaming ends instead, as 0.4's last ngOnChanges did.
import { Component, Input, type OnChanges } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod/v4";
import { settle } from "../testing/components";
import { injectFormName, injectOpenUiContext, setDefaultValue } from "./context";
import { createLibrary, defineComponent } from "./library";
import { OpenUiRenderNodeComponent } from "./render-node.component";
import { OpenUiRendererComponent } from "./renderer.component";

@Component({
  selector: "t-legacy-form",
  imports: [OpenUiRenderNodeComponent],
  template: `<form>
    <openui-render-node [value]="props?.children" [formName]="props?.name" />
  </form>`,
})
class LegacyFormComponent {
  @Input() props: { name: string; children: unknown[] } | null = null;
}

@Component({
  selector: "t-legacy-default",
  template: `<input [name]="props.name" [value]="value()" />`,
})
class LegacyDefaultComponent implements OnChanges {
  @Input() props!: { name: string; fallback: string };
  private readonly openUi = injectOpenUiContext();
  private readonly formName = injectFormName();

  value(): string {
    return (this.openUi.getFieldValue(this.formName, this.props.name) as string) ?? "";
  }

  ngOnChanges(): void {
    setDefaultValue(
      {
        formName: this.formName,
        componentType: "LegacyDefault",
        name: this.props.name,
        existingValue: this.openUi.getFieldValue(this.formName, this.props.name),
        defaultValue: this.props.fallback,
        isStreaming: this.openUi.isStreaming,
      },
      this.openUi,
    );
  }
}

const Field = defineComponent({
  name: "LegacyDefault",
  description: "0.4-style default",
  props: z.object({ name: z.string(), fallback: z.string() }),
  component: LegacyDefaultComponent,
});
const library = createLibrary({
  root: "LegacyForm",
  components: [
    defineComponent({
      name: "LegacyForm",
      description: "form",
      props: z.object({ name: z.string(), children: z.array(Field.ref) }),
      component: LegacyFormComponent,
    }),
    Field,
  ],
});

const program =
  'root = LegacyForm("contact", [a, b])\na = LegacyDefault("size", "large")\nb = LegacyDefault("color", "blue")';

describe("setDefaultValue from ngOnChanges (0.4 pattern)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  async function stream(chunk: number) {
    const fixture = TestBed.createComponent(OpenUiRendererComponent);
    fixture.componentRef.setInput("library", library);
    const set = async (response: string, isStreaming: boolean) => {
      fixture.componentRef.setInput("response", response);
      fixture.componentRef.setInput("isStreaming", isStreaming);
      fixture.detectChanges();
      await settle(fixture);
    };
    for (let end = chunk; end < program.length + chunk; end += chunk) {
      await set(program.slice(0, end), true);
    }
    await set(program, false);
    return fixture;
  }

  it("writes the defaults of a streamed reply once streaming ends", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fixture = await stream(6);
    const inputs = [...fixture.nativeElement.querySelectorAll("input")] as HTMLInputElement[];
    expect(inputs.map((i) => [i.name, i.value])).toEqual([
      ["size", "large"],
      ["color", "blue"],
    ]);
    expect(fixture.componentInstance.context.store.getSnapshot()).toEqual({
      contact: {
        size: { value: "large", componentType: "LegacyDefault" },
        color: { value: "blue", componentType: "LegacyDefault" },
      },
    });
    expect(warn.mock.calls.flat().join("")).not.toMatch(/never|may not/);
  });

  it("keeps a value the field has when streaming ends", async () => {
    const fixture = TestBed.createComponent(OpenUiRendererComponent);
    fixture.componentRef.setInput("library", library);
    fixture.componentRef.setInput("initialState", {
      contact: { size: { value: "small", componentType: "LegacyDefault" } },
    });
    fixture.componentRef.setInput("response", program);
    fixture.componentRef.setInput("isStreaming", true);
    fixture.detectChanges();
    await settle(fixture);
    fixture.componentRef.setInput("isStreaming", false);
    fixture.detectChanges();
    await settle(fixture);
    expect(fixture.componentInstance.context.store.getSnapshot()).toEqual({
      contact: {
        size: { value: "small", componentType: "LegacyDefault" },
        color: { value: "blue", componentType: "LegacyDefault" },
      },
    });
  });
  it("drops the default of an element destroyed before streaming ends", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const fixture = TestBed.createComponent(OpenUiRendererComponent);
    fixture.componentRef.setInput("library", library);
    const set = async (response: string, isStreaming: boolean) => {
      fixture.componentRef.setInput("response", response);
      fixture.componentRef.setInput("isStreaming", isStreaming);
      fixture.detectChanges();
      await settle(fixture);
    };
    await set(program, true);
    // The model rewrites the reply: the color field is gone before streaming ends
    const rewritten = 'root = LegacyForm("contact", [a])\na = LegacyDefault("size", "large")';
    await set(rewritten, true);
    await set(rewritten, false);
    expect(fixture.componentInstance.context.store.getSnapshot()).toEqual({
      contact: { size: { value: "large", componentType: "LegacyDefault" } },
    });
  });
  it("drops the defaults of a message the runtime was replaced for before streaming ends", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const fixture = TestBed.createComponent(OpenUiRendererComponent);
    const set = async (lib: typeof library, response: string, isStreaming: boolean) => {
      fixture.componentRef.setInput("library", lib);
      fixture.componentRef.setInput("response", response);
      fixture.componentRef.setInput("isStreaming", isStreaming);
      fixture.detectChanges();
      await settle(fixture);
    };
    await set(library, program, true);
    // A new library starts a new message, whose reply has only the size field
    const next = createLibrary({
      root: library.root!,
      components: Object.values(library.components),
    });
    const reply = 'root = LegacyForm("contact", [a])\na = LegacyDefault("size", "large")';
    await set(next, reply, true);
    await set(next, reply, false);
    expect(fixture.componentInstance.context.store.getSnapshot()).toEqual({
      contact: { size: { value: "large", componentType: "LegacyDefault" } },
    });
  });
});
