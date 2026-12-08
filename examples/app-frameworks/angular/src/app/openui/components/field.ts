import { type Signal, computed, effect } from "@angular/core";
import {
  injectFormValidation,
  injectIsStreaming,
  parseStructuredRules,
} from "@openuidev/angular-lang";
import type { z } from "zod/v4";
import type { InputSchema } from "../definitions";

let nextId = 0;

/** Registers a field's rules with its Form once streaming ends, and exposes its error. */
export function injectFieldValidation(
  props: () => { name: string; rules?: z.infer<typeof InputSchema>["rules"] },
  value: Signal<unknown>,
) {
  const validation = injectFormValidation();
  const isStreaming = injectIsStreaming();
  const rules = computed(() => parseStructuredRules(props().rules));

  effect((onCleanup) => {
    const name = props().name;
    if (isStreaming() || !rules().length || !validation) return;
    validation.registerField(name, rules(), () => value());
    onCleanup(() => validation.unregisterField(name));
  });

  return {
    id: `openui-field-${nextId++}`,
    required: computed(() => rules().some((rule) => rule.type === "required")),
    error: computed(() => validation?.getFieldError(props().name)),
    clear: () => validation?.clearFieldError(props().name),
    check: (current: unknown) => validation?.validateField(props().name, current, rules()),
  };
}
