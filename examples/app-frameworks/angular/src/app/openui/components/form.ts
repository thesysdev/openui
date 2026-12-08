import { ChangeDetectionStrategy, Component, effect, input } from "@angular/core";
import {
  RenderNode,
  defineComponent,
  injectOpenUiForm,
  provideOpenUiForm,
} from "@openuidev/angular-lang";
import type { z } from "zod/v4";
import { definitions, type FormSchema } from "../definitions";

// The form name keys the fields' values, sent with a button's action as formState.
@Component({
  selector: "openui-form",
  imports: [RenderNode],
  providers: [provideOpenUiForm()],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="grid gap-4" novalidate (submit)="$event.preventDefault()">
      <openui-render-node [value]="props().fields" />
      <div class="flex flex-wrap gap-2">
        <openui-render-node [value]="props().buttons" />
      </div>
    </form>
  `,
})
export class FormView {
  readonly props = input.required<z.infer<typeof FormSchema>>();
  private readonly form = injectOpenUiForm();

  constructor() {
    effect(() => this.form.name.set(this.props().name || undefined));
  }
}

export const Form = defineComponent({ ...definitions.Form, component: FormView });
