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
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { z } from "zod/v4";
import { option, toOption } from "./schemas";

type Plan = Parameters<ReturnType<typeof useTriggerAction>>[2];

type Step = { type: string; refType?: string };

/** Whether an action sends something on, as the chat kit's Button decides: to the assistant, a tool, or a mutation. */
const sends = (plan: unknown) => {
  const steps = (plan as { steps?: Step[] }).steps;
  if (!steps) return true;
  return steps.some(
    (s) =>
      s.type === ACTION_STEPS.ToAssistant ||
      s.type === "custom_action" ||
      (s.type === ACTION_STEPS.Run && s.refType === "mutation"),
  );
};

/**
 * What a Form's send adds to its stored values: the values its untouched plain fields show, and
 * the $variables its controls write. A check that fails stops the send.
 */
export type FormEntry = {
  fields: Set<{ name: string; value: () => unknown }>;
  variables: () => string[];
  checks: Set<() => boolean>;
  submits: Set<{ primary: boolean; enabled: boolean; submit: () => void }>;
};
export const FormEntryContext = createContext<FormEntry | null>(null);

/** A control's state field; inside a Form, a plain field's shown value is sent even if untouched. */
export function useField<T>(name: string, value: T) {
  const field = useStateField(name, value);
  const entry = useContext(FormEntryContext);
  const shown = useRef(value);
  shown.current = value;
  const { isReactive } = field;
  useEffect(() => {
    if (!entry || isReactive) return;
    const item = { name, value: () => shown.current };
    entry.fields.add(item);
    return () => {
      entry.fields.delete(item);
    };
  }, [entry, name, isReactive]);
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
    const step = value as Step & { target?: unknown };
    if (step.type === ACTION_STEPS.Set && typeof step.target === "string") out.add(step.target);
    for (const item of Object.values(value)) writtenVariables(item, out);
  }
  return out;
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
    if (form && sending && !form.validateForm()) return;
    if (entry && sending && ![...entry.checks].every((check) => check())) return;
    // A double click, or Enter then Space, sends once; a different send a moment later still goes.
    if (sending) {
      const now = Date.now();
      let sent = "";
      try {
        sent = JSON.stringify([message, plan, formName && getFieldValue(undefined, formName)]);
      } catch {
        sent = String(now);
      }
      const last = lastSend.current;
      if (now - last.at < 350 || (now - last.at < 1000 && sent === last.sent)) return;
      lastSend.current = { at: now, sent };
    }
    // Read at each sending step, never stored: beside another Form, a form sends only its own values.
    const formState =
      entry && formName && sending
        ? (stored: Record<string, unknown> | undefined) => {
            const raw = stored?.[formName];
            const has = !!raw && typeof raw === "object" && !Array.isArray(raw);
            const own: Record<string, unknown> = { ...(has ? (raw as object) : {}) };
            for (const field of entry.fields) {
              const value = field.value();
              if (value != null && getFieldValue(formName, field.name) === undefined)
                own[field.name] = { value };
            }
            const beside = [...(mountedForms.get(getFieldValue) ?? [])].some(
              (other) => other.name !== formName,
            );
            if (!has && !Object.keys(own).length && !beside) return stored;
            for (const name of entry.variables())
              own[name] = { value: getFieldValue(undefined, name) };
            return { [formName]: own };
          }
        : undefined;
    void trigger(message, formName, plan as Plan, formState);
  };
}

/** A renderer's mounted forms, so a form beside another sends only its own values. */
const mountedForms = new WeakMap<object, Set<{ name: string }>>();

export function useMountedForm(name: string) {
  const renderer = useGetFieldValue();
  useEffect(() => {
    let forms = mountedForms.get(renderer);
    if (!forms) mountedForms.set(renderer, (forms = new Set()));
    const item = { name };
    const all = forms;
    all.add(item);
    return () => {
      all.delete(item);
    };
  }, [renderer, name]);
}

/** A pattern written as a regex literal, "/^\d{6}$/", is read as its source. */
const patternSource = (rule: ParsedRule): ParsedRule =>
  rule.type === "pattern" && typeof rule.arg === "string"
    ? { ...rule, arg: rule.arg.replace(/^\/(.+)\/[dgimsuvy]*$/s, "$1") }
    : rule;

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

/** Which inline field holds which copy of a label, per renderer and form. */
const labelClaims = new WeakMap<object, Map<string, Map<string, number>>>();

function claimsOf(renderer: object, form: string | undefined, label: string) {
  let forms = labelClaims.get(renderer);
  if (!forms) labelClaims.set(renderer, (forms = new Map()));
  const key = `${form ?? ""}\u0000${label}`;
  let claims = forms.get(key);
  if (!claims) forms.set(key, (claims = new Map()));
  return claims;
}

/** Fallback names let go of by an unmounted field, with what that field was. */
const freedNames = new WeakMap<Map<string, number>, Map<number, string>>();

const fingerprint = (props: unknown) => {
  try {
    return JSON.stringify(props) ?? "";
  } catch {
    return "";
  }
};

/**
 * The lowest index no other mounted field with the label holds, skipping a fallback name a
 * different field left with a value still stored, so a wizard's next step starts empty.
 */
function freeIndex(claims: Map<string, number>, id: string, taken?: (index: number) => boolean) {
  const held = new Set<number>();
  for (const [other, index] of claims) if (other !== id) held.add(index);
  let index = 0;
  while (held.has(index) || taken?.(index)) index++;
  return index;
}

const useBrowserLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * The state key of a control: its statement name, else its label, else `fallback` (a placeholder
 * or the component's name). Inline fields that share that text in one Form (or outside any) get
 * "Label 2", "Label 3" in the order they appear, so each keeps its own value.
 */
export function useFieldName(
  label: unknown,
  statementId: string | undefined,
  fallback: unknown,
  props?: unknown,
) {
  const id = useId();
  const renderer = useGetFieldValue();
  const form = useFormName();
  const streaming = useIsStreaming();
  const text = [label, fallback].find((t): t is string => typeof t === "string" && t !== "");
  const shared = statementId ? undefined : text;
  const claims = shared ? claimsOf(renderer, form, shared) : undefined;
  const isFallback = !!shared && !(typeof label === "string" && label) && props !== undefined;
  const latest = useRef({ props, streaming });
  latest.current = { props, streaming };
  // What the field showed when last committed: a cleanup runs after the next render's props are in.
  const committed = useRef({ props, streaming });
  useBrowserLayoutEffect(() => {
    committed.current = { props, streaming };
  });
  const taken = (index: number) => {
    const by = claims && isFallback ? freedNames.get(claims)?.get(index) : undefined;
    if (by === undefined || by === fingerprint(latest.current.props)) return false;
    return renderer(form, index ? `${shared} ${index + 1}` : shared!) !== undefined;
  };
  // Render only reads the claims. A field takes its index once mounted, after a field it replaces
  // has let go, so a lone label keeps its plain key through a remount.
  const guess = claims ? (claims.get(id) ?? freeIndex(claims, id, taken)) : 0;
  const [held, setHeld] = useState(() => ({ claims, index: guess }));
  const index = held.claims === claims ? held.index : guess;
  useBrowserLayoutEffect(() => {
    if (!claims) return;
    const next = freeIndex(claims, id, taken);
    claims.set(id, next);
    freedNames.get(claims)?.delete(next);
    setHeld((prev) =>
      prev.claims === claims && prev.index === next ? prev : { claims, index: next },
    );
    return () => {
      claims.delete(id);
      if (!isFallback || committed.current.streaming) return;
      let freed = freedNames.get(claims);
      if (!freed) freedNames.set(claims, (freed = new Map()));
      freed.set(next, fingerprint(committed.current.props));
    };
  }, [claims, id, isFallback]);
  // State saved before unlabelled fields and inline forms had readable keys sits under the id.
  if (!statementId && !(typeof label === "string" && label) && renderer(form, id) !== undefined)
    return id;
  if (shared) return index ? `${shared} ${index + 1}` : shared;
  return statementId || id;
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
