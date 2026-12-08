import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { NgIcon, provideIcons } from "@ng-icons/core";
import { lucideMinus, lucideTrendingDown, lucideTrendingUp } from "@ng-icons/lucide";
import { defineComponent } from "@openuidev/angular-lang";
import { HlmCardImports } from "@spartan-ng/helm/card";
import type { z } from "zod/v4";
import { definitions, type StatSchema } from "../definitions";

const trends = {
  up: { icon: "lucideTrendingUp", color: "text-green-600 dark:text-green-400" },
  down: { icon: "lucideTrendingDown", color: "text-destructive" },
  neutral: { icon: "lucideMinus", color: "text-muted-foreground" },
};

@Component({
  selector: "openui-stat",
  imports: [HlmCardImports, NgIcon],
  providers: [provideIcons({ lucideTrendingUp, lucideTrendingDown, lucideMinus })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div hlmCard size="sm" class="min-w-0 flex-[1_1_10rem]">
      <div hlmCardContent class="grid gap-1">
        <span class="text-muted-foreground">{{ props().label }}</span>
        <span class="text-2xl font-semibold tabular-nums">{{ props().value }}</span>
        @if (props().change) {
          <span class="flex items-center gap-1" [class]="trend().color">
            <ng-icon [name]="trend().icon" />
            {{ props().change }}
          </span>
        }
      </div>
    </div>
  `,
})
export class StatView {
  readonly props = input.required<z.infer<typeof StatSchema>>();
  protected trend() {
    return trends[this.props().trend ?? "neutral"] ?? trends.neutral;
  }
}

export const Stat = defineComponent({ ...definitions.Stat, component: StatView });
