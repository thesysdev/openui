import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { defineComponent } from "@openuidev/angular-lang";
import type { z } from "zod/v4";
import { markdown } from "../markdown";
import { textContentSchema, textContentSpec } from "./text-content.schema";

@Component({
  selector: "openui-text-content",
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="prose-chat" [innerHTML]="html()"></div>`,
})
export class TextContentView {
  readonly props = input.required<z.infer<typeof textContentSchema>>();
  protected readonly html = computed(() => markdown(this.props().text ?? ""));
}

export const TextContent = defineComponent({ ...textContentSpec, component: TextContentView });
