import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { NgIcon, provideIcons } from "@ng-icons/core";
import {
  lucideCircleAlert,
  lucideCircleCheck,
  lucideInfo,
  lucideTriangleAlert,
} from "@ng-icons/lucide";
import { defineComponent } from "@openuidev/angular-lang";
import { HlmAlertImports } from "@spartan-ng/helm/alert";
import type { z } from "zod/v4";
import { markdown } from "../markdown";
import { definitions, type CalloutSchema } from "../definitions";

const icons = {
  info: "lucideInfo",
  success: "lucideCircleCheck",
  warning: "lucideTriangleAlert",
  error: "lucideCircleAlert",
};

@Component({
  selector: "openui-callout",
  imports: [HlmAlertImports, NgIcon],
  providers: [
    provideIcons({ lucideInfo, lucideCircleCheck, lucideTriangleAlert, lucideCircleAlert }),
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      hlmAlert
      class="flex-[1_1_14rem]"
      [variant]="props().variant === 'error' ? 'destructive' : 'default'"
    >
      <ng-icon [name]="icons[props().variant] ?? icons.info" />
      <h4 hlmAlertTitle>{{ props().title }}</h4>
      @if (props().description) {
        <p hlmAlertDescription [innerHTML]="description()"></p>
      }
    </div>
  `,
})
export class CalloutView {
  readonly props = input.required<z.infer<typeof CalloutSchema>>();
  protected readonly icons = icons;
  protected readonly description = computed(() => markdown(this.props().description ?? "", true));
}

export const Callout = defineComponent({ ...definitions.Callout, component: CalloutView });
