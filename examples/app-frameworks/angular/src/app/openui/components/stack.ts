import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { RenderNode, defineComponent } from "@openuidev/angular-lang";
import type { z } from "zod/v4";
import { definitions, type StackSchema } from "../definitions";

const gaps = { sm: "gap-3", md: "gap-4", lg: "gap-6" };

@Component({
  selector: "openui-stack",
  imports: [RenderNode],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="grid min-w-0" [class]="gaps[props().gap ?? 'md']">
      <openui-render-node [value]="props().children" />
    </div>
  `,
})
export class StackView {
  readonly props = input.required<z.infer<typeof StackSchema>>();
  protected readonly gaps = gaps;
}

export const Stack = defineComponent({ ...definitions.Stack, component: StackView });
