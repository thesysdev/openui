import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { defineComponent, injectIsStreaming, injectStateField } from "@openuidev/angular-lang";
import { HlmInput } from "@spartan-ng/helm/input";
import { HlmLabel } from "@spartan-ng/helm/label";
import type { z } from "zod/v4";
import { injectFieldValidation } from "./field";
import { definitions, type InputSchema } from "../definitions";

@Component({
  selector: "openui-input",
  imports: [HlmInput, HlmLabel, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="grid gap-2">
      <label hlmLabel [for]="check.id">{{ props().label }}{{ check.required() ? " *" : "" }}</label>
      <input
        hlmInput
        [id]="check.id"
        [name]="props().name"
        [type]="props().type || 'text'"
        [placeholder]="props().placeholder ?? ''"
        [disabled]="isStreaming()"
        [attr.aria-invalid]="check.error() ? true : null"
        [(ngModel)]="field.value"
        (ngModelChange)="check.clear()"
        (blur)="check.check(field.value())"
      />
      @if (check.error()) {
        <p class="text-destructive text-sm">{{ check.error() }}</p>
      }
    </div>
  `,
})
export class InputView {
  readonly props = input.required<z.infer<typeof InputSchema>>();
  protected readonly field = injectStateField(() => ({
    name: this.props().name,
    value: this.props().value,
  }));
  protected readonly isStreaming = injectIsStreaming();
  protected readonly check = injectFieldValidation(this.props, this.field.value);
}

export const Input = defineComponent({ ...definitions.Input, component: InputView });
