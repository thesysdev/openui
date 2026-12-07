import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { RenderNode, defineComponent } from "@openuidev/angular-lang";
import { HlmCardImports } from "@spartan-ng/helm/card";
import type { z } from "zod/v4";
import { definitions, type CardSchema } from "../definitions";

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
  readonly props = input.required<z.infer<typeof CardSchema>>();
}

export const Card = defineComponent({ ...definitions.Card, component: CardView });
