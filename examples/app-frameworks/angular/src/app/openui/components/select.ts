import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { defineComponent, injectIsStreaming, injectStateField } from "@openuidev/angular-lang";
import { HlmLabel } from "@spartan-ng/helm/label";
import { HlmSelectImports } from "@spartan-ng/helm/select";
import type { z } from "zod/v4";
import { injectFieldValidation } from "./field";
import { definitions, type SelectSchema } from "../definitions";

@Component({
  selector: "openui-select",
  imports: [HlmSelectImports, HlmLabel, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="grid gap-2">
      <label hlmLabel [for]="check.id">{{ props().label }}{{ check.required() ? " *" : "" }}</label>
      <hlm-select
        [disabled]="isStreaming()"
        [(ngModel)]="field.value"
        (ngModelChange)="check.check($event)"
      >
        <hlm-select-trigger
          class="w-full"
          [buttonId]="check.id"
          [aria-invalid]="check.error() ? true : undefined"
        >
          <hlm-select-value [placeholder]="props().placeholder || 'Select an option'" />
        </hlm-select-trigger>
        <hlm-select-content *hlmSelectPortal>
          @for (option of props().options ?? []; track $index) {
            <hlm-select-item [value]="option">{{ option }}</hlm-select-item>
          }
        </hlm-select-content>
      </hlm-select>
      @if (check.error()) {
        <p class="text-destructive text-sm">{{ check.error() }}</p>
      }
    </div>
  `,
})
export class SelectView {
  readonly props = input.required<z.infer<typeof SelectSchema>>();
  protected readonly field = injectStateField(() => ({
    name: this.props().name,
    value: this.props().value,
  }));
  protected readonly isStreaming = injectIsStreaming();
  protected readonly check = injectFieldValidation(this.props, this.field.value);
}

export const Select = defineComponent({ ...definitions.Select, component: SelectView });
