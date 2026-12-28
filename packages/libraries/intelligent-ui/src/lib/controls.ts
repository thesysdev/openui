"use client";

/**
 * What the controls' bindings share: running an action, a field's rules inside
 * a Form, a control's state key, and option lists. The markup a field draws
 * (label, required marker, error) is the Field component.
 */
import {
  ACTION_STEPS,
  isReactiveAssign,
  parseStructuredRules,
  useFormName,
  useFormValidation,
  useGetFieldValue,
  useIsStreaming,
  useStateField,
  useTriggerAction,
  type ParsedRule,
} from "@openuidev/react-lang";
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useInsertionEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { z } from "zod/v4";
import { option, toOption } from "./schemas";

type Plan = Parameters<ReturnType<typeof useTriggerAction>>[2];

type Step = { type: string; refType?: string; target?: string };

const sendsOn = (s: Step) =>
  s.type === ACTION_STEPS.ToAssistant ||
  s.type === "custom_action" ||
  (s.type === ACTION_STEPS.Run && s.refType === "mutation");

const writes = (s: Step) => s.type === ACTION_STEPS.Set || s.type === ACTION_STEPS.Reset;

/** Whether an action sends something on, as the chat kit's Button decides: to the assistant, a tool, or a mutation. */
const sends = (plan: unknown) => {
  const steps = (plan as { steps?: Step[] }).steps;
  if (!steps) return true;
  return steps.some(sendsOn);
};

/** What a Form's send adds to its stored values; a check that fails stops the send. */
export type FormEntry = {
  fields: Set<{ name: string; target?: string; value: () => unknown }>;
  /** Defaults and bindings from earlier wizard steps, scoped to this form name. */
  previous: Map<string, unknown>;
  variables: () => string[];
  checks: Set<() => boolean>;
  submits: Set<{ primary: boolean; enabled: boolean; submit: () => void }>;
};
export const FormEntryContext = createContext<FormEntry | null>(null);

// A stored form can itself have a single field called "value". Track page controls by
// their registration instead of guessing from the shape of the stored object.
const pageFields = new WeakMap<object, Set<string>>();

/** A control's state field; inside a Form, a plain field's shown value is sent even if untouched. */
export function useField<T>(name: string, value: T) {
  const field = useStateField(name, value);
  const renderer = useGetFieldValue();
  const entry = useContext(FormEntryContext);
  const shown = useRef(value);
  shown.current = value;
  const { isReactive } = field;
  // A name still streaming in may be cut short, or be another $variable's.
  const streaming = useIsStreaming();
  const target = !streaming && isReactiveAssign(value) ? value.target : undefined;
  useBrowserLayoutEffect(() => {
    if (streaming || (isReactive && !target)) return;
    if (!entry) {
      if (target) return;
      let keys = pageFields.get(renderer);
      if (!keys) pageFields.set(renderer, (keys = new Set()));
      keys.add(name);
      return () => {
        keys.delete(name);
      };
    }
    const item = { name, target, value: () => shown.current };
    entry.previous.delete(target ?? name);
    entry.fields.add(item);
    return () => {
      entry.fields.delete(item);
    };
  }, [entry, name, isReactive, target, renderer, streaming]);
  return field;
}

/** Inside a Form, stops a send while `check` returns false. */
export function useFormCheck(check: () => boolean) {
  const entry = useContext(FormEntryContext);
  const latest = useRef(check);
  latest.current = check;
  useEffect(() => {
    if (!entry) return;
    const item = () => latest.current();
    entry.checks.add(item);
    return () => {
      entry.checks.delete(item);
    };
  }, [entry]);
}

/** Inside a Form, a Button whose action sends is one Enter in a text field may run. */
export function useFormSubmit(
  plan: unknown,
  enabled: boolean,
  primary: boolean,
  submit: () => void,
) {
  const entry = useContext(FormEntryContext);
  const latest = useRef(submit);
  latest.current = submit;
  const active = !!entry && (!plan || sends(plan));
  useEffect(() => {
    if (!entry || !active) return;
    const item = { primary, enabled, submit: () => latest.current() };
    entry.submits.add(item);
    return () => {
      entry.submits.delete(item);
    };
  }, [entry, active, primary, enabled]);
}

/** What Enter runs: the one primary Button that sends, and nothing while it is disabled. */
export function enterSubmit(entry: FormEntry) {
  const primary = [...entry.submits].filter((s) => s.primary);
  return primary.length === 1 && primary[0].enabled ? primary[0].submit : undefined;
}

/** The $variables a tree of props writes: bound fields and @Set steps. */
export function writtenVariables(value: unknown, out = new Set<string>()): Set<string> {
  if (isReactiveAssign(value)) out.add(value.target);
  else if (Array.isArray(value)) for (const item of value) writtenVariables(item, out);
  else if (value && typeof value === "object") {
    const step = value as Step;
    if (step.type === ACTION_STEPS.Set && typeof step.target === "string") out.add(step.target);
    for (const item of Object.values(value)) writtenVariables(item, out);
  }
  return out;
}

/** The $variables bound by fields inside the page's Forms, on screen or not. */
function formVariables(node: unknown, inForm = false, out = new Set<string>()): Set<string> {
  if (!node || typeof node !== "object") return out;
  const { typeName, k, name, props, mappedProps, args, type, target } = node as Record<
    string,
    unknown
  >;
  const values = (props ?? mappedProps) as Record<string, { k?: string; n?: string }> | undefined;
  if (inForm && values)
    for (const ref of [values["value"], values["checked"], values["seconds"]])
      if (ref?.k === "StateRef" && ref.n) out.add(ref.n);
  if (inForm && k === "Comp" && name === "Set" && Array.isArray(args) && args[0]?.k === "StateRef")
    out.add(args[0].n);
  if (inForm && type === ACTION_STEPS.Set && typeof target === "string") out.add(target);
  const form = inForm || typeName === "Form" || (k === "Comp" && name === "Form");
  // mappedProps holds the same nodes as args.
  for (const child of Object.values(mappedProps ?? node)) formVariables(child, form, out);
  return out;
}

/** A step replaces the whole group of fields. Hiding an optional field or removing
 * one list row leaves the other fields in place and must not snapshot their defaults. */
function changeStep(entry: FormEntry, steps: Step[], run: () => void) {
  const before = new Map(
    [...entry.fields].map(({ name, target, value }) => [
      target ?? name,
      target ? undefined : value(),
    ]),
  );
  flushSync(run);
  if (!entry.fields.size) return;
  for (const { name, target } of entry.fields) if (before.has(target ?? name)) return;
  for (const [key, value] of before) entry.previous.set(key, value);
  for (const step of steps)
    if (step.type === ACTION_STEPS.Set && step.target) entry.previous.set(step.target, undefined);
}

/**
 * Runs an action prop. With no action, a button sends its label to the
 * assistant. Inside a Form, anything that sends checks the fields' rules first
 * and stops on an error; a @Set step, such as a stepper's +, never does.
 */
export function useRunAction() {
  const trigger = useTriggerAction();
  const formName = useFormName();
  const form = useFormValidation();
  const entry = useContext(FormEntryContext);
  const getFieldValue = useGetFieldValue();
  const lastSend = useRef({ at: 0, sent: "" });
  return (message: string, plan: unknown, sendLabel: boolean) => {
    if (!plan && !sendLabel) return;
    const sending = !plan || sends(plan);
    const valid = () =>
      (!form || form.validateForm()) && (!entry || [...entry.checks].every((check) => check()));
    if (sending && !valid()) return;
    // A double click, or Enter then Space, sends once; a different send a moment later still goes.
    if (sending) {
      const now = Date.now();
      let sent = "";
      try {
        const bindings = entry?.variables().map((name) => [name, getFieldValue(undefined, name)]);
        const fields =
          entry &&
          [...entry.fields]
            .filter(({ target }) => !target)
            .map(({ name, value }) => [name, getFieldValue(formName, name) ?? value()]);
        // Outside a Form the page's own fields and $variables tell two sends apart.
        const page = entry
          ? undefined
          : [...[...keysOf(getFieldValue).values()].map((key) => key.held ?? key.want)].map(
              (name) => [name, getFieldValue(undefined, name)],
            );
        sent = JSON.stringify([message, plan, fields, bindings, page]);
      } catch {
        sent = String(now);
      }
      const last = lastSend.current;
      if (now - last.at < 1000 && sent === last.sent) return;
      lastSend.current = { at: now, sent };
    }
    const steps = (plan as { steps?: Step[] } | undefined)?.steps;
    // Read at each step that sends or opens a link: the form's and the page's values, no other form's.
    const formState: Parameters<typeof trigger>[3] =
      entry && formName
        ? (stored, page) => {
            if (steps?.some(writes)) flushSync(() => {});
            const own = { ...(stored?.[formName] as Record<string, unknown> | undefined) };
            const variables = new Set(entry.variables());
            for (const [key, value] of entry.previous) {
              if (key.startsWith("$")) variables.add(key);
              else if (!Object.hasOwn(own, key) && value != null) own[key] = { value };
            }
            for (const { name, target, value } of entry.fields) {
              if (target) variables.add(target);
              else if (!Object.hasOwn(own, name) && value() != null) own[name] = { value: value() };
            }
            // What the page itself holds goes along too, such as a plan picked above the form.
            const shared: Record<string, unknown> = {};
            const inForms = formVariables(page.program?.root);
            for (const [name, value] of Object.entries(page.values))
              if (
                name.startsWith("$") ? !inForms.has(name) : pageFields.get(getFieldValue)?.has(name)
              )
                shared[name] = value;
            // $variables stay at the top level, where initialState restores them from.
            for (const name of variables) shared[name] = getFieldValue(undefined, name);
            return { ...shared, [formName]: own };
          }
        : undefined;
    if (entry && !sending && steps?.some((s) => s.type === ACTION_STEPS.Set)) {
      changeStep(entry, steps, () => {
        void trigger(message, formName, plan as Plan, formState);
      });
      return;
    }
    const first = steps?.findIndex(sendsOn) ?? -1;
    if ((form || entry) && first > 0 && steps!.slice(0, first).some(writes)) {
      // An earlier @Set or @Reset may empty a required field: check again before the send.
      void trigger(message, formName, { steps: steps!.slice(0, first) } as Plan, formState);
      flushSync(() => {});
      if (!valid()) return;
      void trigger(message, formName, { steps: steps!.slice(first) } as Plan, formState);
      return;
    }
    void trigger(message, formName, plan as Plan, formState);
  };
}

// An invalid expression would otherwise silently disable validation for the field.
function checkedPattern(rule: ParsedRule, source: string): ParsedRule {
  try {
    new RegExp(source);
    return { ...rule, arg: source };
  } catch {
    return { ...rule, arg: "(?!)" };
  }
}

/** A pattern written as a regex literal, "/^\d{6}$/i", is read as its source; i, m and s apply. */
const patternSource = (rule: ParsedRule): ParsedRule => {
  if (rule.type !== "pattern" || typeof rule.arg !== "string") return rule;
  const [, source, flags] = /^\/(.+)\/([dgimsuvy]*)$/s.exec(rule.arg) ?? [];
  if (!source) return checkedPattern(rule, rule.arg);
  const kept = flags?.replace(/[^ims]/g, "");
  if (!kept) return checkedPattern(rule, source);
  const arg = `(?${kept}:${source})`;
  try {
    new RegExp(arg);
    return { ...rule, arg };
  } catch {
    // A browser without inline flags checks the pattern without them.
    return checkedPattern(rule, source);
  }
};

/**
 * A field's rules inside a Form. Registers them so a send checks the field
 * first, and returns the field's error, whether it is required, and handlers
 * that check it (on blur) and clear it (on edit). Outside a Form, or with no
 * rules, it does nothing.
 */
export function useFieldRules(name: string, rules: unknown, value: unknown) {
  const form = useFormValidation();
  // Registered per field: two fields briefly share a name, and one letting go dropped the other's rules.
  const slot = `${name}\u0000${useId()}`;
  const key = JSON.stringify(rules ?? null);
  // Keyed on the rules' content: the program re-creates the object each render.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const parsed = useMemo(() => parseStructuredRules(rules).map(patternSource), [key]);
  const latest = useRef(value);
  latest.current = value;
  const active = !!form && parsed.length > 0;
  const register = form?.registerField;
  const unregister = form?.unregisterField;
  useEffect(() => {
    if (!register || !unregister || parsed.length === 0) return;
    register(slot, parsed, () => latest.current);
    return () => unregister(slot);
  }, [register, unregister, slot, parsed]);
  return {
    required: active && parsed.some((rule) => rule.type === "required"),
    error: active ? form.errors[slot] : undefined,
    check: () => {
      if (active) form.validateField(slot, latest.current, parsed);
    },
    clear: () => {
      if (active) form.clearFieldError(slot);
    },
  };
}

/** The mounted fields of a form: the key each asks for, and the one it holds. */
type FieldKeys = Map<string, { want: string; fixed: boolean; held?: string }>;
const fieldKeys = new WeakMap<object, Map<string, FieldKeys>>();

function keysOf(renderer: object, form = "") {
  let forms = fieldKeys.get(renderer);
  if (!forms) fieldKeys.set(renderer, (forms = new Map()));
  let keys = forms.get(form);
  if (!keys) forms.set(form, (keys = new Map()));
  return keys;
}

/** `want`, or the first "want 2", "want 3" that no other field holds or is itself called. */
function freeKey(keys: FieldKeys, id: string, want: string) {
  const others = [...keys].filter(([other]) => other !== id).map(([, key]) => key);
  for (let n = 1; ; n++) {
    const key = n === 1 ? want : `${want} ${n}`;
    if (!others.some((o) => o.held === key || (o.want === key && (o.fixed || n > 1)))) return key;
  }
}

const useBrowserLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** A control's state key: its statement name, else its label, else `fallback`; a taken key gets "Label 2". */
export function useFieldName(label: unknown, statementId: string | undefined, fallback: unknown) {
  const id = useId();
  const renderer = useGetFieldValue();
  const form = useFormName();
  const text = [label, fallback].find((t): t is string => typeof t === "string" && t !== "");
  const want = statementId || text || id;
  const fixed = !!statementId;
  const keys = keysOf(renderer, form);
  // Render only reads the keys; a field takes its own once mounted.
  const guess = fixed ? want : (keys.get(id)?.held ?? freeKey(keys, id, want));
  const [taken, setTaken] = useState(() => ({ keys, want, key: guess }));
  const key = taken.keys === keys && taken.want === want ? taken.key : guess;
  // Runs for every new field before any of them takes a key, so "Name 2" knows a label says it.
  useInsertionEffect(() => {
    keys.set(id, { want, fixed });
    return () => {
      keys.delete(id);
    };
  }, [keys, id, want, fixed]);
  useBrowserLayoutEffect(() => {
    const own = keys.get(id);
    if (!own) return;
    const next = fixed ? want : freeKey(keys, id, want);
    own.held = next;
    setTaken((prev) =>
      prev.keys === keys && prev.want === want && prev.key === next
        ? prev
        : { keys, want, key: next },
    );
    return () => {
      own.held = undefined;
    };
  }, [keys, id, want, fixed]);
  // State saved before unlabelled fields and inline forms had readable keys sits under the id.
  if (!statementId && !(typeof label === "string" && label) && renderer(form, id) !== undefined)
    return id;
  return key;
}

/** Option lists, shared by Select, SegmentedControl and RadioGroup. */
export const options = z.array(option);
export const optionList = (value: unknown) =>
  Array.isArray(value) ? value.flat().flatMap((o) => toOption(o) ?? []) : [];

export const choice = z.union([
  z.string(),
  z.object({ value: z.string(), label: z.string(), description: z.string().optional() }),
]);
export type Choice = { value: string; label: string; description?: string };
export const choiceList = (value: unknown): Choice[] => optionList(value);
