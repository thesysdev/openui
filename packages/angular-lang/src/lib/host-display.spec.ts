import { Component, Input } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod/v4";
import { createLibrary, defineComponent } from "./library";
import { OpenUiRenderNodeComponent } from "./render-node.component";
import { OpenUiRendererComponent } from "./renderer.component";

@Component({
  selector: "t-grid",
  imports: [OpenUiRenderNodeComponent],
  template: `<openui-render-node [value]="props.children" />`,
  styles: [":host { display: grid; }"],
})
class GridComponent {
  @Input() props!: { children: unknown[] };
}

@Component({ selector: "t-plain", template: `<p>{{ props.text }}</p>` })
class PlainComponent {
  @Input() props!: { text: string };
}

const Plain = defineComponent({
  name: "Plain",
  description: "text",
  props: z.object({ text: z.string() }),
  component: PlainComponent,
});
const library = createLibrary({
  root: "Grid",
  components: [
    Plain,
    defineComponent({
      name: "Grid",
      description: "grid",
      props: z.object({ children: z.array(Plain.ref) }),
      component: GridComponent,
    }),
  ],
});

describe("component hosts", () => {
  afterEach(() => TestBed.resetTestingModule());

  it("have display: contents unless the component's :host sets a display", async () => {
    const fixture = TestBed.createComponent(OpenUiRendererComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.componentRef.setInput("library", library);
    fixture.componentRef.setInput("response", 'root = Grid([a])\na = Plain("hi")');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const grid = fixture.nativeElement.querySelector("t-grid") as HTMLElement;
    const plain = fixture.nativeElement.querySelector("t-plain") as HTMLElement;
    expect(plain.textContent).toBe("hi");
    expect(grid.getAttribute("style")).toBeNull();
    expect(plain.getAttribute("style")).toBeNull();
    expect(getComputedStyle(grid).display).toBe("grid");
    expect(getComputedStyle(plain).display).toBe("contents");
    fixture.nativeElement.remove();
  });
});
