// library.extend() with Angular renderers: add, override and slot components, base untouched.
import { ChangeDetectionStrategy, Component, Input } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, expect, it } from "vitest";
import { z } from "zod/v4";
import { settle } from "../testing/components";
import { createLibrary, defineComponent } from "./library";
import { OpenUiRenderNodeComponent } from "./render-node.component";
import { OpenUiRendererComponent } from "./renderer.component";

@Component({
  selector: "t-ext-text",
  template: `<p class="text">{{ props.text }}</p>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TextComponent {
  @Input() props!: { text: string };
}

@Component({
  selector: "t-ext-heading",
  template: `<h2 class="text">{{ props.text }}</h2>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class HeadingComponent {
  @Input() props!: { text: string };
}

@Component({
  selector: "t-ext-badge",
  template: `<mark>{{ props.label }}</mark>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class BadgeComponent {
  @Input() props!: { label: string };
}

@Component({
  selector: "t-ext-panel",
  imports: [OpenUiRenderNodeComponent],
  template: `<section><openui-render-node [value]="props.children" /></section>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class PanelComponent {
  @Input() props!: { children: unknown[] };
}

const textProps = z.object({ text: z.string() });
const Text = defineComponent({
  name: "Text",
  props: textProps,
  description: "Text",
  component: TextComponent,
});
const BigText = defineComponent({
  name: "Text",
  props: textProps,
  description: "Text",
  component: HeadingComponent,
});
const Panel = defineComponent({
  name: "Panel",
  props: z.object({ children: z.array(z.union([Text.ref])) }),
  description: "Panel",
  component: PanelComponent,
});
const Badge = defineComponent({
  name: "Badge",
  props: z.object({ label: z.string() }),
  description: "Badge",
  component: BadgeComponent,
});
const base = createLibrary({ root: "Panel", components: [Panel, Text] });

beforeEach(async () => {
  await TestBed.configureTestingModule({ imports: [OpenUiRendererComponent] }).compileComponents();
});
afterEach(() => TestBed.resetTestingModule());

/** The tag and text of each rendered element of interest. */
async function rendered(library: typeof base, response: string): Promise<string[]> {
  const fixture = TestBed.createComponent(OpenUiRendererComponent);
  fixture.componentRef.setInput("library", library);
  fixture.componentRef.setInput("response", response);
  fixture.detectChanges();
  await settle(fixture);
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  return [...root.querySelectorAll("p, h2, mark")].map(
    (el) => `${el.tagName.toLowerCase()}:${el.textContent}`,
  );
}

it("adds a component and renders a program using it", async () => {
  const lib = base.extend({ components: { add: [Badge] } });
  expect(Object.keys(lib.components)).toEqual(["Panel", "Text", "Badge"]);
  expect(await rendered(lib, 'root = Badge("new")')).toEqual(["mark:new"]);
});

it("overrides a component: the new renderer is used everywhere, inside other components too", async () => {
  const lib = base.extend({ components: { override: [BigText] } });
  expect(await rendered(lib, 'root = Panel([Text("a"), Text("b")])')).toEqual(["h2:a", "h2:b"]);
});

it('adds a component into a parent\'s slot ("Parent.prop"), in the prompt and when rendered', async () => {
  const lib = base.extend({
    components: { add: [{ component: Badge, slots: ["Panel.children"] }] },
  });
  expect(lib.prompt()).toMatch(/\nPanel\(children: \(Text \| Badge\)\[\]\)/);
  expect(await rendered(lib, 'root = Panel([Text("a"), Badge("b")])')).toEqual(["p:a", "mark:b"]);
});

it("leaves the base library untouched", async () => {
  const prompt = base.prompt();
  const schema = JSON.stringify(base.toJSONSchema());
  base.extend({ components: { add: [{ component: Badge, slots: ["Panel.children"] }] } });
  base.extend({ components: { override: [BigText] } });
  expect(Object.keys(base.components)).toEqual(["Panel", "Text"]);
  expect(base.components["Text"]).toBe(Text);
  expect(base.prompt()).toBe(prompt);
  expect(JSON.stringify(base.toJSONSchema())).toBe(schema);
  expect(await rendered(base, 'root = Panel([Text("a")])')).toEqual(["p:a"]);
});
