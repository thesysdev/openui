import { Component, Input } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod/v4";
import { injectFormName, injectOpenUiContext } from "./context";
import { createLibrary, defineComponent } from "./library";
import { OpenUiRenderNodeComponent } from "./render-node.component";
import { OpenUiRendererComponent } from "./renderer.component";

// 0.4-style components: the form passes its name with [formName], the field keeps what
// injectFormName() returned and passes it on as the form name.
@Component({
  selector: "legacy-form",
  imports: [OpenUiRenderNodeComponent],
  template: `<form>
    <openui-render-node [value]="props?.children" [formName]="props?.name" />
  </form>`,
})
class LegacyForm {
  @Input() props: { name: string; children: unknown[] } | null = null;
}

@Component({
  selector: "legacy-field",
  template: `<input [name]="props?.name" [value]="value()" (input)="onInput($event)" />`,
})
class LegacyField {
  @Input() props: { name: string } | null = null;
  readonly formName = injectFormName();
  readonly context = injectOpenUiContext();

  value(): string {
    return (this.context.getFieldValue(this.formName, this.props!.name) as string) ?? "";
  }

  onInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.context.setFieldValue(this.formName, "LegacyField", this.props!.name, value, true);
  }
}

const Field = defineComponent({
  name: "LegacyField",
  description: "",
  props: z.object({ name: z.string() }),
  component: LegacyField,
});
const Form = defineComponent({
  name: "LegacyForm",
  description: "",
  props: z.object({ name: z.string(), children: z.array(Field.ref) }),
  component: LegacyForm,
});
const library = createLibrary({ components: [Form, Field], root: "LegacyForm" });

describe("0.4-style form names", () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [OpenUiRendererComponent],
    }).compileComponents();
  });
  afterEach(() => TestBed.resetTestingModule());

  it("[formName] and the injectFormName() result store under the real form name", async () => {
    const fixture = TestBed.createComponent(OpenUiRendererComponent);
    const updates: Record<string, unknown>[] = [];
    fixture.componentInstance.stateUpdate.subscribe((state) => updates.push(state));
    fixture.componentRef.setInput("library", library);
    fixture.componentRef.setInput("initialState", {
      contact: { q: { value: "saved", componentType: "LegacyField" } },
    });
    fixture.componentRef.setInput("response", 'root = LegacyForm("contact", [LegacyField("q")])');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const input = fixture.nativeElement.querySelector("input") as HTMLInputElement;
    expect(input.value).toBe("saved");

    input.value = "typed";
    input.dispatchEvent(new Event("input"));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(updates.at(-1)).toEqual({
      contact: { q: { value: "typed", componentType: "LegacyField" } },
    });
  });
});
