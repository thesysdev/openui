import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { RenderNode, defineComponent } from "@openuidev/angular-lang";
import { HlmCardImports } from "@spartan-ng/helm/card";
import type { z } from "zod/v4";
import { cardSchema, cardSpec } from "./card.schema";

@Component({
  selector: "openui-card",
  imports: [RenderNode, HlmCardImports],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section hlmCard class="min-w-0 flex-[1_1_14rem]">
      <div hlmCardHeader>
        <h3 hlmCardTitle>{{ props().title }}</h3>
        @if (props().description) {
          <p hlmCardDescription>{{ props().description }}</p>
        }
      </div>
      <div hlmCardContent class="grid gap-4">
        <openui-render-node [value]="props().children" />
      </div>
    </section>
  `,
})
export class CardView {
  readonly props = input.required<z.infer<typeof cardSchema>>();
}

export const Card = defineComponent({ ...cardSpec, component: CardView });
