// 0.4's documented pattern: the deprecated setDefaultValue called from ngOnChanges with the
// context's streaming flag. In 1.3 an element is not re-rendered when streaming ends (its props
// keep their identity), so ngOnChanges does not run again and the default is not written.
import { ChangeDetectionStrategy, Component, Input, type OnChanges } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod/v4";
import { settle } from "../testing/components";
import { injectOpenUiContext, setDefaultValue } from "./context";
import { createLibrary, defineComponent } from "./library";
import { OpenUiRendererComponent } from "./renderer.component";

@Component({
  selector: "t-legacy-default",
  template: `{{ props.name }}`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class LegacyDefaultComponent implements OnChanges {
  @Input() props!: { name: string; fallback: string };
  private readonly openUi = injectOpenUiContext();

  ngOnChanges(): void {
    setDefaultValue(
      {
        componentType: "LegacyDefault",
        name: this.props.name,
        existingValue: this.openUi.getFieldValue(undefined, this.props.name),
        defaultValue: this.props.fallback,
        isStreaming: this.openUi.isStreaming,
      },
      this.openUi,
    );
  }
}

const library = createLibrary({
  root: "LegacyDefault",
  components: [
    defineComponent({
      name: "LegacyDefault",
      description: "0.4-style default",
      props: z.object({ name: z.string(), fallback: z.string() }),
      component: LegacyDefaultComponent,
    }),
  ],
});

describe("setDefaultValue from ngOnChanges (0.4 pattern)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  it("writes nothing for a streamed reply", async () => {
    const fixture = TestBed.createComponent(OpenUiRendererComponent);
    fixture.componentRef.setInput("library", library);
    const set = async (response: string, isStreaming: boolean) => {
      fixture.componentRef.setInput("response", response);
      fixture.componentRef.setInput("isStreaming", isStreaming);
      fixture.detectChanges();
      await settle(fixture);
    };
    await set('root = LegacyDefault("size", "large")', true);
    await set('root = LegacyDefault("size", "large")', false);
    expect(fixture.componentInstance.context.store.getSnapshot()).toEqual({});
  });
});
