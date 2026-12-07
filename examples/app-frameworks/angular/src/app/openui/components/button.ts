import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import {
  ACTION_STEPS,
  defineComponent,
  injectFormName,
  injectFormValidation,
  injectIsStreaming,
  injectTriggerAction,
} from "@openuidev/angular-lang";
import { HlmButton } from "@spartan-ng/helm/button";
import type { z } from "zod/v4";
import { definitions, type ButtonSchema } from "../definitions";

const variants = { primary: "default", secondary: "secondary", outline: "outline" } as const;

@Component({
  selector: "openui-button",
  imports: [HlmButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      hlmBtn
      type="button"
      [variant]="variants[props().variant ?? 'primary']"
      [disabled]="isStreaming()"
      (click)="press()"
    >
      {{ props().label }}
    </button>
  `,
})
export class ButtonView {
  readonly props = input.required<z.infer<typeof ButtonSchema>>();
  protected readonly variants = variants;
  protected readonly isStreaming = injectIsStreaming();
  private readonly trigger = injectTriggerAction();
  private readonly formName = injectFormName();
  private readonly validation = injectFormValidation();

  protected press(): void {
    const { label, action, variant = "primary" } = this.props();
    // A primary button in a form validates it first when its action sends or saves the form.
    if (this.validation && variant === "primary") {
      const steps =
        action && "steps" in action && Array.isArray(action.steps) ? action.steps : null;
      const needsValidation =
        !steps ||
        steps.some(
          (step) =>
            step.type === ACTION_STEPS.ToAssistant ||
            step.type === "custom_action" ||
            (step.type === ACTION_STEPS.Run && step.refType === "mutation"),
        );
      if (needsValidation && !this.validation.validateForm()) return;
    }
    void this.trigger(label, this.formName, action);
  }
}

export const Button = defineComponent({ ...definitions.Button, component: ButtonView });
