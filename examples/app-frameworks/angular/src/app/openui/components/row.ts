import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { RenderNode, defineComponent } from "@openuidev/angular-lang";
import type { z } from "zod/v4";
import { definitions, type RowSchema } from "../definitions";

// Component hosts are display: contents, so the children's own elements are the flex items.
@Component({
  selector: "openui-row",
  imports: [RenderNode],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-wrap gap-3">
      <openui-render-node [value]="props().children" />
    </div>
  `,
})
export class RowView {
  readonly props = input.required<z.infer<typeof RowSchema>>();
}

export const Row = defineComponent({ ...definitions.Row, component: RowView });
