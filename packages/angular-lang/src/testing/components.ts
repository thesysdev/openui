// Minimal components for the package specs: react-ui's Stack, TextContent, Form, Input and
// Button behaviour, built on the public API only.
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  EventEmitter,
  inject,
  Input,
  Output,
  signal,
  type OnChanges,
} from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import {
  action,
  ACTION_STEPS,
  defineFunction,
  parseStructuredRules,
  type ActionEvent,
  type ActionPlan,
  type ElementNode,
  type OpenUIError,
  type StateField,
} from "@openuidev/lang-core";
import { reactive, type ActionConfig } from "@openuidev/lang-core/runtime";
import { z } from "zod/v4";
import {
  injectEvaluationContext,
  injectFormNameSignal,
  injectIsStreaming,
  injectSetDefaultValue,
  injectStateField,
  injectStore,
  injectTriggerAction,
} from "../lib/context";
import { injectOpenUiForm, provideOpenUiForm } from "../lib/form";
import { createLibrary, defineComponent } from "../lib/library";
import { OpenUiRenderNodeComponent } from "../lib/render-node.component";
import { OpenUiRendererComponent } from "../lib/renderer.component";
import { injectFormValidation } from "../lib/validation";

/** Render counts by text, from ngOnChanges (a package render). */
export const renders = new Map<string, number>();

@Component({
  selector: "t-text",
  template: `<p>{{ props.text }}</p>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TextComponent implements OnChanges {
  @Input() props!: { text: string };
  ngOnChanges(): void {
    renders.set(this.props.text, (renders.get(this.props.text) ?? 0) + 1);
  }
}

@Component({
  selector: "t-maybe-throw",
  template: `<b>{{ text() }}</b>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class MaybeThrowComponent {
  @Input() props!: { text: string };
  protected text(): string {
    if (this.props.text.startsWith("boom")) throw new Error("boom");
    return this.props.text;
  }
}

/** Throws from ngOnChanges (not its template) on text starting with boom. */
@Component({
  selector: "t-throw-on-changes",
  template: `<u>{{ shown }}</u>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class ThrowOnChangesComponent implements OnChanges {
  @Input() props!: { text: string };
  protected shown = "";
  ngOnChanges(): void {
    if (this.props.text.startsWith("boom")) throw new Error("boom in ngOnChanges");
    this.shown = this.props.text;
  }
}

/** Lifecycle of `Lifecycle` instances, by instance number. */
export const lifecycle: string[] = [];
/** `throwAll` makes every Lifecycle throw; `reset()` starts a test afresh. */
export const lifecycleControl = {
  throwAll: false,
  instances: 0,
  reset() {
    lifecycle.length = 0;
    this.throwAll = false;
    this.instances = 0;
  },
};

/** Logs init and destroy; throws in its template on text starting with boom. */
@Component({
  selector: "t-lifecycle",
  template: `<s>{{ text() }}</s>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class LifecycleComponent {
  @Input() props!: { text: string };
  private readonly id = ++lifecycleControl.instances;
  ngOnInit(): void {
    lifecycle.push(`init ${this.id}`);
  }
  ngOnDestroy(): void {
    lifecycle.push(`destroy ${this.id}`);
    if (this.props.text === "bad teardown") throw new Error("teardown boom");
  }
  protected text(): string {
    if (lifecycleControl.throwAll || this.props.text.startsWith("boom")) throw new Error("boom");
    return this.props.text;
  }
}

/** Throws in its template on its first render, and in ngOnDestroy (it never initialised). */
@Component({
  selector: "t-broken-teardown",
  template: `<i>{{ text() }}</i>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class BrokenTeardownComponent {
  @Input() props!: { text: string };
  protected text(): string {
    throw new Error("render boom");
  }
  ngOnDestroy(): void {
    throw new Error("teardown boom");
  }
}

/** Records what a component sees on init; declares `props` only. */
@Component({
  selector: "t-probe",
  template: `<i>probe</i>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class ProbeComponent {
  static last: ProbeComponent | null = null;
  @Input() props!: { name: string; fallback?: string };
  readonly evaluationContext = injectEvaluationContext();
  private readonly host: HTMLElement = inject(ElementRef).nativeElement;
  private readonly current = signal<{ name: string; fallback?: string }>({ name: "" });
  connectedOnInit = false;
  get connected(): boolean {
    return this.host.isConnected;
  }

  constructor() {
    ProbeComponent.last = this;
    injectSetDefaultValue(() => ({
      name: this.current().name,
      existingValue: undefined,
      defaultValue: this.current().fallback,
    }));
  }

  ngOnChanges(): void {
    this.current.set(this.props);
  }

  ngOnInit(): void {
    this.connectedOnInit = this.host.isConnected;
  }
}
export { ProbeComponent };

@Component({
  selector: "t-stack",
  imports: [OpenUiRenderNodeComponent],
  template: `<section><openui-render-node [value]="props.children" /></section>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class StackComponent {
  @Input() props!: { children: unknown[] };
}

@Component({
  selector: "t-form",
  imports: [OpenUiRenderNodeComponent],
  providers: [provideOpenUiForm()],
  template: `<div role="form">
    <openui-render-node [value]="props.fields" /><openui-render-node [value]="props.buttons" />
  </div>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class FormComponent implements OnChanges {
  @Input() props!: { name: string; buttons: unknown; fields: unknown };
  private readonly form = injectOpenUiForm();
  ngOnChanges(): void {
    this.form.name.set(this.props.name);
  }
}

@Component({
  selector: "t-input",
  template: `<input
      [name]="field.name()"
      [value]="field.value() ?? ''"
      [disabled]="streaming()"
      (input)="onInput($event)"
    /><span class="error">{{ validation?.errors()[field.name()] }}</span>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class InputComponent implements OnChanges {
  @Input() props!: Props;
  // JIT specs have no signal inputs: the props input feeds a signal
  private readonly p = signal<Props>({ name: "" });
  protected readonly field = injectStateField(() => ({
    name: this.p().name,
    value: this.p().value,
  }));
  protected readonly streaming = injectIsStreaming();
  protected readonly validation = injectFormValidation();
  private readonly rules = computed(() => parseStructuredRules(this.p().rules));

  constructor() {
    effect((onCleanup) => {
      const name = this.field.name();
      const rules = this.rules();
      if (this.streaming() || !rules.length || !this.validation) return;
      this.validation.registerField(name, rules, () => this.field.value());
      onCleanup(() => this.validation?.unregisterField(name));
    });
  }

  ngOnChanges(): void {
    this.p.set(this.props);
  }

  onInput(event: Event): void {
    this.field.value.set((event.target as HTMLInputElement).value);
  }
}

type Props = { name: string; rules?: unknown; value?: StateField<string | undefined> };

/** A control with a value input and a valueChange output, as ngModel or a model() input has. */
@Component({
  selector: "t-bound-control",
  template: `<input
    [name]="name"
    [value]="value ?? ''"
    (input)="valueChange.emit($any($event.target).value)"
  />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class BoundControlComponent {
  @Input() name = "";
  @Input() value: string | undefined;
  @Output() readonly valueChange = new EventEmitter<string>();
}

// Binds the field's value signal both ways, as [(ngModel)]="field.value" does
@Component({
  selector: "t-bound-input",
  imports: [BoundControlComponent],
  template: `<t-bound-control [name]="field.name()" [(value)]="field.value" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class BoundInputComponent implements OnChanges {
  @Input() props!: Props;
  private readonly p = signal<Props>({ name: "" });
  protected readonly field = injectStateField(() => ({
    name: this.p().name,
    value: this.p().value,
  }));

  ngOnChanges(): void {
    this.p.set(this.props);
  }
}

@Component({
  selector: "t-button",
  template: `<button [disabled]="streaming()" (click)="press()">{{ props.label }}</button>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class ButtonComponent {
  @Input() props!: { label: string; action?: ActionPlan | ActionConfig; variant?: string };
  private readonly trigger = injectTriggerAction();
  private readonly formName = injectFormNameSignal();
  private readonly validation = injectFormValidation();
  protected readonly streaming = injectIsStreaming();

  press(): void {
    const { action, label } = this.props;
    if (this.validation && (this.props.variant ?? "primary") === "primary") {
      const steps = action && "steps" in action ? action.steps : undefined;
      const validates =
        !steps ||
        steps.some(
          (s) =>
            s.type === ACTION_STEPS.ToAssistant ||
            s.type === "custom_action" ||
            (s.type === ACTION_STEPS.Run && s.refType === "mutation"),
        );
      if (validates && !this.validation.validateForm()) return;
    }
    void this.trigger(label, this.formName(), action);
  }
}

const Text = defineComponent({
  name: "Text",
  description: "text",
  props: z.object({ text: z.string() }),
  component: TextComponent,
});
const BoundInput = defineComponent({
  name: "BoundInput",
  description: "input bound two-way to the field's value signal",
  props: z.object({ name: z.string(), value: reactive(z.string().optional()) }),
  component: BoundInputComponent,
});

const Input_ = defineComponent({
  name: "Input",
  description: "input",
  props: z.object({
    name: z.string(),
    rules: z.object({ required: z.boolean().optional() }).optional(),
    value: reactive(z.string().optional()),
  }),
  component: InputComponent,
});
const Button = defineComponent({
  name: "Button",
  description: "button",
  props: z.object({
    label: z.string(),
    action: action().optional(),
    variant: z.string().optional(),
  }),
  component: ButtonComponent,
});
const Form = defineComponent({
  name: "Form",
  description: "form",
  props: z.object({ name: z.string(), buttons: z.array(Button.ref), fields: z.array(z.any()) }),
  component: FormComponent,
});
const MaybeThrow = defineComponent({
  name: "MaybeThrow",
  description: "throws on text starting with boom",
  props: z.object({ text: z.string() }),
  component: MaybeThrowComponent,
});
const ThrowOnChanges = defineComponent({
  name: "ThrowOnChanges",
  description: "throws in ngOnChanges on text starting with boom",
  props: z.object({ text: z.string() }),
  component: ThrowOnChangesComponent,
});
const Lifecycle = defineComponent({
  name: "Lifecycle",
  description: "logs its lifecycle; throws on text starting with boom",
  props: z.object({ text: z.string() }),
  component: LifecycleComponent,
});
const BrokenTeardown = defineComponent({
  name: "BrokenTeardown",
  description: "throws while rendering and while tearing down",
  props: z.object({ text: z.string() }),
  component: BrokenTeardownComponent,
});
const Probe = defineComponent({
  name: "Probe",
  description: "records its environment",
  props: z.object({ name: z.string(), fallback: z.string().optional() }),
  component: ProbeComponent,
});
@Component({
  selector: "t-store-text",
  template: `<i>{{ store.get(props.name) }}</i>`,
  // Eager, as `ng update` marks existing components: reads the store in its template (0.4)
  changeDetection: ChangeDetectionStrategy.Eager,
})
class StoreTextComponent {
  @Input() props!: { name: string };
  protected readonly store = injectStore();
}
const StoreText = defineComponent({
  name: "StoreText",
  description: "shows a store value",
  props: z.object({ name: z.string() }),
  component: StoreTextComponent,
});
const Stack = defineComponent({
  name: "Stack",
  description: "stack",
  props: z.object({ children: z.array(z.any()) }),
  component: StackComponent,
});

export const library = createLibrary({
  components: [
    ...[Stack, Text, Input_, BoundInput, Button, Form],
    ...[MaybeThrow, ThrowOnChanges, Lifecycle, BrokenTeardown, Probe, StoreText],
  ],
  root: "Stack",
  functions: [
    defineFunction({
      name: "Shout",
      description: "upper case",
      params: z.object({ text: z.string() }),
      returns: z.string(),
      fn: ({ text }) => text.toUpperCase(),
    }),
  ],
});

export interface Mounted {
  fixture: ComponentFixture<OpenUiRendererComponent>;
  events: ActionEvent[];
  states: Record<string, unknown>[];
  errors: OpenUIError[][];
  calls: { tool: string; args: unknown }[];
  /** Feed text (and the streaming flag) as the host does, then settle. */
  set(response: string, isStreaming?: boolean): Promise<void>;
  text(): string;
  press(label: string): Promise<void>;
  type(name: string, value: string): Promise<void>;
}

export async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  for (let i = 0; i < 3; i++) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
  }
}

/** A Renderer with the test library, recording what a host records. */
export async function mount(
  response: string,
  options: {
    tools?: Record<string, (args: Record<string, unknown>) => Promise<unknown>>;
    isStreaming?: boolean;
    onError?: boolean;
  } = {},
): Promise<Mounted> {
  const fixture = TestBed.createComponent(OpenUiRendererComponent);
  const calls: Mounted["calls"] = [];
  const tools = Object.fromEntries(
    Object.entries(options.tools ?? {}).map(([name, fn]) => [
      name,
      (args: Record<string, unknown>) => {
        calls.push({ tool: name, args });
        return fn(args);
      },
    ]),
  );
  const m: Mounted = {
    fixture,
    events: [],
    states: [],
    errors: [],
    calls,
    async set(text, isStreaming = false) {
      fixture.componentRef.setInput("response", text);
      fixture.componentRef.setInput("isStreaming", isStreaming);
      fixture.detectChanges();
      await settle(fixture);
    },
    text: () => fixture.nativeElement.textContent,
    async press(label) {
      const button = [...fixture.nativeElement.querySelectorAll("button")].find(
        (b: HTMLButtonElement) => b.textContent === label,
      );
      button.click();
      await settle(fixture);
    },
    async type(name, value) {
      const input = fixture.nativeElement.querySelector(`input[name="${name}"]`);
      input.value = value;
      input.dispatchEvent(new Event("input"));
      await settle(fixture);
    },
  };
  fixture.componentInstance.action.subscribe((e) => m.events.push(JSON.parse(JSON.stringify(e))));
  fixture.componentInstance.stateUpdate.subscribe((s) => m.states.push(s));
  if (options.onError) fixture.componentInstance.error.subscribe((e) => m.errors.push(e));
  fixture.componentRef.setInput("library", library);
  fixture.componentRef.setInput("toolProvider", tools);
  await m.set(response, options.isStreaming);
  return m;
}

/** An element, for specs that hand a RenderNode a value directly. */
export function elementNode<P extends Record<string, unknown>>(
  typeName: string,
  props: P,
  statementId?: string,
): ElementNode {
  return {
    type: "element",
    typeName,
    props,
    partial: false,
    ...(statementId !== undefined ? { statementId } : {}),
  } as ElementNode;
}
