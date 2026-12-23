/**
 * What the controls' bindings share: running an action, a field's rules inside a Form, and a
 * control's state key. Everything a caller passes that can change is a function, read when needed:
 * a value read once in `setup` would never follow the program.
 */
import {
  ACTION_STEPS,
  isReactiveAssign,
  parseStructuredRules,
  useFormName,
  useFormValidation,
  useGetFieldValue,
  useStateField,
  useTriggerAction,
  type ParsedRule,
} from "@openuidev/vue-lang";
import {
  computed,
  inject,
  nextTick,
  onBeforeMount,
  onBeforeUnmount,
  onMounted,
  queuePostFlushCb,
  shallowRef,
  watch,
  type InjectionKey,
} from "vue";
import { usePageEffect } from "../vue/effect";
import { useUniqueId } from "../vue/id";

type Trigger = ReturnType<typeof useTriggerAction>;
type Plan = Parameters<Trigger>[2];

type Step = { type: string; refType?: string };

const sendsOn = (s: Step) =>
  s.type === ACTION_STEPS.ToAssistant ||
  s.type === "custom_action" ||
  (s.type === ACTION_STEPS.Run && s.refType === "mutation");

const writes = (s: Step) => s.type === ACTION_STEPS.Set || s.type === ACTION_STEPS.Reset;

/** Whether an action sends something on: to the assistant, a tool, or a mutation. */
const sends = (plan: unknown) => {
  const { steps } = plan as { steps?: Step[] };
  return !steps || steps.some(sendsOn);
};

/** What a Form's send adds to its stored values; a check that fails stops the send. */
export interface FormEntry {
  fields: Set<{ name: string; value: () => unknown }>;
  variables: () => string[];
  checks: Set<() => boolean>;
  submits: Set<{ primary: boolean; enabled: boolean; submit: () => void }>;
  /** Hears the keys of its fields, those in a panel drawn elsewhere on the page too. */
  keydown: (event: KeyboardEvent) => void;
}
export const FORM_ENTRY: InjectionKey<FormEntry> = Symbol("intelligent-ui-form");
export const useFormEntry = () => inject(FORM_ENTRY, null);

/** Keeps `item()` in one of a Form's sets while this component is mounted and `when()` holds. */
function useEntry<T>(
  set: Set<T> | undefined,
  sources: () => readonly unknown[],
  item: () => T | null,
) {
  usePageEffect(sources, () => {
    const added = set ? item() : null;
    if (!added) return;
    set!.add(added);
    return () => void set!.delete(added);
  });
}

/** A control's state field; inside a Form, a plain field's shown value is sent even if untouched. */
export function useField<T>(name: () => string, value: () => T) {
  const field = useStateField(name, value);
  useEntry(
    useFormEntry()?.fields,
    () => [name(), field.isReactive],
    () => (field.isReactive ? null : { name: name(), value }),
  );
  return field;
}

/** Inside a Form, stops a send while `check` returns false. */
export function useFormCheck(check: () => boolean) {
  useEntry(
    useFormEntry()?.checks,
    () => [],
    () => check,
  );
}

/** Inside a Form, a Button whose action sends is one Enter in a text field may run. */
export function useFormSubmit(
  plan: () => unknown,
  enabled: () => boolean,
  primary: () => boolean,
  submit: () => void,
) {
  const active = () => !plan() || sends(plan());
  useEntry(
    useFormEntry()?.submits,
    () => [active(), primary(), enabled()],
    () => (active() ? { primary: primary(), enabled: enabled(), submit } : null),
  );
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
 * Runs an action prop. With no action, a button sends its label to the assistant. Inside a Form,
 * anything that sends checks the fields' rules first and stops on an error; a @Set step, such as a
 * stepper's +, never does.
 */
export function useRunAction() {
  const trigger = useTriggerAction();
  const formName = useFormName();
  const form = useFormValidation();
  const entry = useFormEntry();
  const getFieldValue = useGetFieldValue();
  let lastSend = { at: 0, sent: "" };
  const valid = () =>
    (!form || form.validateForm()) && (!entry || [...entry.checks].every((check) => check()));

  /** What a send would carry, to tell two sends apart. */
  const contents = (message: string, plan: unknown, now: number) => {
    try {
      const bindings = entry?.variables().map((name) => [name, getFieldValue(undefined, name)]);
      const fields =
        entry &&
        [...entry.fields].map(({ name, value }) => [
          name,
          getFieldValue(formName?.value, name) ?? value(),
        ]);
      // Outside a Form the page's own fields and $variables tell two sends apart.
      const page = entry
        ? undefined
        : [...keysOf(getFieldValue).values()]
            .map((key) => key.held ?? key.want)
            .map((name) => [name, getFieldValue(undefined, name)]);
      return JSON.stringify([message, plan, fields, bindings, page]);
    } catch {
      return String(now);
    }
  };

  return async (message: string, plan: unknown, sendLabel: boolean) => {
    if (!plan && !sendLabel) return;
    const sending = !plan || sends(plan);
    if (sending && !valid()) return;
    // A double click, or Enter then Space, sends once; a different send a moment later still goes.
    // Set before anything waits, so a second click cannot slip in between.
    if (sending) {
      const now = Date.now();
      const sent = contents(message, plan, now);
      if (now - lastSend.at < 1000 && sent === lastSend.sent) return;
      lastSend = { at: now, sent };
    }
    const steps = (plan as { steps?: Step[] } | undefined)?.steps;
    const first = steps?.findIndex(sendsOn) ?? -1;
    if ((form || entry) && first > 0 && steps!.slice(0, first).some(writes)) {
      // An earlier @Set or @Reset may empty, add or remove a field: check again before the send,
      // once the page has followed. React does that at once (flushSync); Vue on its next tick.
      void trigger(message, formName?.value, { steps: steps!.slice(0, first) } as Plan);
      await nextTick();
      if (!valid()) return;
      void trigger(message, formName?.value, { steps: steps!.slice(first) } as Plan);
      return;
    }
    void trigger(message, formName?.value, plan as Plan);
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
 * A field's rules inside a Form. Registers them so a send checks the field first, and returns the
 * field's error, whether it is required, and handlers that check it (on blur) and clear it (on
 * edit). Outside a Form, or with no rules, it does nothing.
 */
export function useFieldRules(name: () => string, rules: () => unknown, value: () => unknown) {
  const form = useFormValidation();
  const id = useUniqueId();
  // Registered per field: two fields briefly share a name, and one letting go dropped the other's rules.
  const slot = computed(() => `${name()}\u0000${id}`);
  // Keyed on the rules' content: the program makes a new object each time it is evaluated.
  const key = computed(() => JSON.stringify(rules() ?? null));
  const parsed = computed(() =>
    parseStructuredRules(JSON.parse(key.value) as unknown).map(patternSource),
  );
  const active = () => !!form && parsed.value.length > 0;
  usePageEffect(
    () => [slot.value, parsed.value] as const,
    ([field, list]) => {
      if (!form || list.length === 0) return;
      form.registerField(field, list, value);
      return () => form.unregisterField(field);
    },
  );
  return {
    get required() {
      return active() && parsed.value.some((rule) => rule.type === "required");
    },
    get error() {
      return active() ? form!.errors[slot.value] : undefined;
    },
    check: () => {
      if (active()) form!.validateField(slot.value, value(), parsed.value);
    },
    clear: () => {
      if (active()) form!.clearFieldError(slot.value);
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

/**
 * A control's state key: its statement name, else its label, else `fallback`; a taken key gets
 * "Label 2".
 *
 * Every new field says which key it wants before any takes one, so "Name 2" knows that a label
 * says it: Vue runs `onBeforeMount` of all of them before the first `onMounted`. The label may still
 * be streaming in, or the statement get its name, so both run again when that changes. A changed
 * field queues its turn while the page is updated, so that it and the new ones take theirs in the
 * order of the page. A watcher with `flush: "post"` would come before all new ones.
 *
 * React also reads state saved under a field's id, from before fields had readable keys. This
 * library never saved any.
 */
export function useFieldName(
  label: () => unknown,
  statementId: () => string | undefined,
  fallback: () => unknown,
) {
  const id = useUniqueId();
  const renderer = useGetFieldValue();
  const form = useFormName();
  const wanted = computed(() => {
    const text = [label(), fallback()].find((one) => typeof one === "string" && one !== "");
    return {
      keys: keysOf(renderer, form?.value),
      want: statementId() || (text as string | undefined) || id,
      fixed: !!statementId(),
    };
  });
  type Wanted = typeof wanted.value;
  // Drawing only reads the keys; a field takes its own once mounted.
  const guess = ({ keys, want, fixed }: Wanted) =>
    fixed ? want : (keys.get(id)?.held ?? freeKey(keys, id, want));
  const same = (a: Wanted, b: Wanted) =>
    a.keys === b.keys && a.want === b.want && a.fixed === b.fixed;
  const taken = shallowRef({ ...wanted.value, key: guess(wanted.value) });

  // Where this field is registered. A field that leaves because its form became another one must go
  // from the form it was in.
  let at: FieldKeys | undefined;
  const ask = ({ keys, want, fixed }: Wanted) => {
    at?.delete(id);
    at = keys;
    keys.set(id, { want, fixed });
  };
  const leave = () => {
    at?.delete(id);
    at = undefined;
  };
  const take = () => {
    const { keys, want, fixed } = wanted.value;
    const own = keys.get(id);
    if (!own) return;
    own.held = fixed ? want : freeKey(keys, id, want);
    taken.value = { keys, want, fixed, key: own.held };
  };
  onBeforeMount(() => ask(wanted.value));
  onMounted(take);
  watch(wanted, (now, before) => {
    if (same(now, before)) return;
    ask(now);
    queuePostFlushCb(take);
  });
  onBeforeUnmount(leave);

  return () => {
    const { keys, want } = wanted.value;
    return taken.value.keys === keys && taken.value.want === want
      ? taken.value.key
      : guess(wanted.value);
  };
}
