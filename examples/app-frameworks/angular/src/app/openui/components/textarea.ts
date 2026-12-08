import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { defineComponent, injectIsStreaming, injectStateField } from "@openuidev/angular-lang";
import { HlmLabel } from "@spartan-ng/helm/label";
import { HlmTextarea } from "@spartan-ng/helm/textarea";
import type { z } from "zod/v4";
import { injectFieldValidation } from "./field";
import { definitions, type TextareaSchema } from "../definitions";

@Component({
  selector: "openui-textarea",
  imports: [HlmTextarea, HlmLabel, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="grid gap-2">
      <label hlmLabel [for]="check.id">{{ props().label }}{{ check.required() ? " *" : "" }}</label>
      <textarea
        hlmTextarea
        [id]="check.id"
        [name]="props().name"
        [placeholder]="props().placeholder ?? ''"
        [disabled]="isStreaming()"
        [attr.aria-invalid]="check.error() ? true : null"
        [(ngModel)]="field.value"
        (ngModelChange)="check.clear()"
        (blur)="check.check(field.value())"
      ></textarea>
      @if (check.error()) {
        <p class="text-destructive text-sm">{{ check.error() }}</p>
      }
    </div>
  `,
})
export class TextareaView {
  readonly props = input.required<z.infer<typeof TextareaSchema>>();
  protected readonly field = injectStateField(() => ({
    name: this.props().name,
    value: this.props().value,
  }));
  protected readonly isStreaming = injectIsStreaming();
  protected readonly check = injectFieldValidation(this.props, this.field.value);
}

export const Textarea = defineComponent({ ...definitions.Textarea, component: TextareaView });
