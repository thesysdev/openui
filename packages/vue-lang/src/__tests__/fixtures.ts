// A small component library and mount helper shared by the Renderer tests.
import { action, type ActionPlan } from "@openuidev/lang-core";
import { reactive } from "@openuidev/lang-core/runtime";
import { flushPromises, mount } from "@vue/test-utils";
import { defineComponent as defineVueComponent, h, onBeforeUpdate, type VNodeChild } from "vue";
import { z } from "zod/v4";
import { useFormName, useTriggerAction } from "../context.js";
import {
  componentRenderProps,
  createLibrary,
  defineComponent,
  type ComponentRenderer,
  type ComponentRenderProps,
} from "../library.js";
import { Renderer, type RendererProps } from "../Renderer.js";
import { useStateField } from "../useStateField.js";

/** A component renderer declaring `props`, `renderNode` and `statementId`, with `props` typed. */
export function defineRenderer<P>(
  setup: (p: ComponentRenderProps<P>) => () => VNodeChild,
): ComponentRenderer<P> {
  return defineVueComponent({
    props: componentRenderProps,
    setup: (p) => setup(p as ComponentRenderProps<P>),
  }) as ComponentRenderer<P>;
}

/** Render count per text, to see which Text components re-rendered. */
export const textRenders = new Map<string, number>();

const TextView = defineRenderer<{ text: string }>((p) => {
  const count = () => textRenders.set(p.props.text, (textRenders.get(p.props.text) ?? 0) + 1);
  count();
  onBeforeUpdate(count);
  return () => h("p", { class: "text" }, String(p.props.text));
});

const StackView = defineRenderer<{ children: unknown[] }>(
  (p) => () => h("div", { class: "stack" }, [p.renderNode(p.props.children)]),
);

const ButtonView = defineRenderer<{ label: string; action?: ActionPlan }>((p) => {
  const trigger = useTriggerAction();
  const formName = useFormName();
  return () =>
    h(
      "button",
      { onClick: () => trigger(p.props.label, formName?.value, p.props.action) },
      p.props.label,
    );
});

const FieldView = defineRenderer<{ name: string; value?: string }>((p) => {
  const field = useStateField(
    () => p.props.name,
    () => p.props.value,
  );
  return () =>
    h("input", {
      name: field.name,
      value: field.value ?? "",
      onInput: (e: Event) => field.setValue((e.target as HTMLInputElement).value),
    });
});

const def = <T extends z.ZodObject>(name: string, props: T, component: ComponentRenderer<any>) =>
  defineComponent({ name, props, description: name, component });

export const Text = def("Text", z.object({ text: z.string() }), TextView);
export const Stack = def("Stack", z.object({ children: z.array(z.any()) }), StackView);
export const Btn = def(
  "Btn",
  z.object({ label: z.string(), action: action().optional() }),
  ButtonView,
);
export const Field = def(
  "Field",
  z.object({ name: z.string(), value: reactive(z.string().optional()) }),
  FieldView,
);

export const library = createLibrary({ root: "Stack", components: [Stack, Text, Btn, Field] });

/** Mounts a Renderer and collects its events, errors and state updates. */
export function render(response: string, props: Partial<RendererProps> = {}) {
  const events: unknown[] = [];
  const errors: unknown[][] = [];
  const states: Record<string, unknown>[] = [];
  const wrapper = mount(Renderer, {
    attachTo: document.body,
    props: {
      response,
      library,
      onAction: (e) => events.push(e),
      onError: (e) => errors.push(e),
      onStateUpdate: (s) => states.push(s),
      ...props,
    },
  });
  const texts = () => wrapper.findAll(".text").map((t) => t.text());
  const click = async (label: string) => {
    const button = wrapper.findAll("button").find((b) => b.text() === label);
    if (!button) throw new Error(`no button ${label}`);
    await button.trigger("click");
    await flushPromises();
  };
  const type = async (name: string, value: string) => {
    await wrapper.find(`input[name="${name}"]`).setValue(value);
    await flushPromises();
  };
  return { wrapper, events, errors, states, texts, click, type };
}
