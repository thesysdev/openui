import { Component, inject, Injector, Input, runInInjectionContext, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod/v4";
import { injectFormName, injectFormNameSignal } from "./context";
import { createLibrary, defineComponent } from "./library";
import { OpenUiRenderNodeComponent } from "./render-node.component";
import { OpenUiRendererComponent } from "./renderer.component";
import { FORM_NAME_FROM_LIVE, OPENUI_FORM_NAME, OPENUI_LIVE_FORM_NAME } from "./tokens";

const live = (name: ReturnType<typeof signal<string | undefined>>) => [
  { provide: OPENUI_LIVE_FORM_NAME, useValue: { name, issued: new Set() } },
  FORM_NAME_FROM_LIVE,
];

describe("OPENUI_FORM_NAME keeps its 0.4 shape (string | undefined)", () => {
  afterEach(() => TestBed.resetTestingModule());

  it("an app-provided string reaches injectFormName and the live name", () => {
    const injector = Injector.create({
      providers: [{ provide: OPENUI_FORM_NAME, useValue: "contact" }],
    });
    runInInjectionContext(injector, () => {
      expect(inject(OPENUI_FORM_NAME)).toBe("contact");
      expect(injectFormName()).toBe("contact");
      expect(injectFormNameSignal()()).toBe("contact");
    });
  });

  it("no provider: undefined", () => {
    runInInjectionContext(Injector.create({ providers: [] }), () => {
      expect(injectFormName()).toBeUndefined();
      expect(injectFormNameSignal()()).toBeUndefined();
    });
  });

  it("a form's live name: OPENUI_FORM_NAME is its value, the signal follows it", () => {
    const name = signal<string | undefined>("con");
    const injector = Injector.create({ providers: live(name) });
    runInInjectionContext(injector, () => {
      expect(inject(OPENUI_FORM_NAME)).toBe("con");
      const followed = injectFormNameSignal();
      name.set("contact");
      expect(followed()).toBe("contact");
      expect(injectFormName()).toBe("contact");
      // A later component in the same injector still follows the live name.
      expect(injectFormNameSignal()).toBe(followed);
    });
  });

  it("an app's own OPENUI_FORM_NAME inside a form wins over the outer live name", () => {
    const outer = Injector.create({ providers: live(signal("outer")) });
    const inner = Injector.create({
      providers: [{ provide: OPENUI_FORM_NAME, useValue: "inner" }],
      parent: outer,
    });
    runInInjectionContext(inner, () => {
      expect(injectFormName()).toBe("inner");
      expect(injectFormNameSignal()()).toBe("inner");
    });
  });
});

@Component({
  selector: "tok-form",
  imports: [OpenUiRenderNodeComponent],
  template: `<openui-render-node [value]="props?.children" [formName]="props?.name" />`,
})
class TokForm {
  @Input() props: { name: string; children: unknown[] } | null = null;
}

@Component({ selector: "tok-field", template: `<i>{{ formName }}</i>` })
class TokField {
  @Input() props: unknown;
  readonly formName = inject(OPENUI_FORM_NAME, { optional: true });
}

const Field = defineComponent({
  name: "TokField",
  description: "",
  props: z.object({}),
  component: TokField,
});
const Form = defineComponent({
  name: "TokForm",
  description: "",
  props: z.object({ name: z.string(), children: z.array(Field.ref) }),
  component: TokForm,
});

it("a 0.4 component injecting OPENUI_FORM_NAME under [formName] gets the string", async () => {
  await TestBed.configureTestingModule({ imports: [OpenUiRendererComponent] }).compileComponents();
  const fixture = TestBed.createComponent(OpenUiRendererComponent);
  fixture.componentRef.setInput(
    "library",
    createLibrary({ components: [Form, Field], root: "TokForm" }),
  );
  fixture.componentRef.setInput("response", 'root = TokForm("contact", [TokField()])');
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  expect(fixture.nativeElement.querySelector("i").textContent).toBe("contact");
  TestBed.resetTestingModule();
});
