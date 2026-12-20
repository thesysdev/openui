/**
 * Ported from react-lang 1.2.0 hooks/useOpenUIState.ts and context.ts.
 */
import type { Store } from "../store";

/** Unwrap { value, componentType } wrapper from form field entries. Returns raw value. */
export function unwrapFieldValue(v: unknown): unknown {
  if (
    v &&
    typeof v === "object" &&
    !Array.isArray(v) &&
    "value" in (v as Record<string, unknown>)
  ) {
    return (v as Record<string, unknown>).value;
  }
  return v;
}

/** A `$variable` holding an object of its own is read whole; a field's wrapper is unwrapped. */
export function readStored(store: Store, name: string, declared?: unknown): unknown {
  const stored = store.get(name);
  if (!/^\$[A-Za-z_]\w*$/.test(name) || !stored || typeof stored !== "object") {
    return unwrapFieldValue(stored);
  }
  const extra = Object.keys(stored).some((key) => key !== "value" && key !== "componentType");
  // `$item = {value: 5}`: declared as an object, and a live wrapper always has componentType.
  const object = !!declared && typeof declared === "object" && !Array.isArray(declared);
  return extra || (object && !("componentType" in stored)) ? stored : unwrapFieldValue(stored);
}

type GetFieldValue = (formName: string | undefined, name: string) => unknown;
type SetFieldValue = (
  formName: string | undefined,
  componentType: string | undefined,
  name: string,
  value: unknown,
  shouldTriggerSaveCallback?: boolean,
) => void;

interface FieldAccess {
  getFieldValue: GetFieldValue;
  setFieldValue: SetFieldValue;
  /** The form state an action event carries: the named form, or the whole store. */
  getFormPayload(formName?: string): Record<string, unknown> | undefined;
}

/** Field reads and writes over the store. `onStateUpdate` is read live on every write. */
export function createFieldAccess(
  store: Store,
  onStateUpdate: () => ((state: Record<string, unknown>) => void) | undefined,
  declared: (name: string) => unknown = () => undefined,
): FieldAccess {
  return {
    getFieldValue(formName, name) {
      if (!formName) return readStored(store, name, declared(name));
      const formData = store.get(formName);
      if (!formData || typeof formData !== "object" || Array.isArray(formData)) return undefined;
      return unwrapFieldValue((formData as Record<string, unknown>)[name]);
    },

    setFieldValue(formName, componentType, name, value, shouldTriggerSaveCallback = true) {
      const wrapped = { value, componentType };
      if (!formName) {
        store.set(name, wrapped);
      } else {
        const raw = store.get(formName);
        const formData =
          raw && typeof raw === "object" && !Array.isArray(raw)
            ? (raw as Record<string, unknown>)
            : {};
        store.set(formName, { ...formData, [name]: wrapped });
      }
      if (shouldTriggerSaveCallback) {
        onStateUpdate()?.(store.getSnapshot());
      }
    },

    getFormPayload(formName) {
      if (formName) {
        const raw = store.get(formName);
        if (raw && typeof raw === "object" && !Array.isArray(raw)) {
          return { [formName]: raw };
        }
      }
      return store.getSnapshot();
    },
  };
}

/** A component's default value, persisted once streaming finishes unless the user set one. */
export interface DefaultValueRequest {
  formName?: string;
  componentType?: string;
  name: string;
  existingValue: unknown;
  defaultValue: unknown;
  /** Defaults to `false` (only local state, no message persistence). */
  shouldTriggerSaveCallback?: boolean;
}

/** The set-default rule, gated on what components see as streaming (`blocked`). */
export function createApplyDefault(
  blocked: boolean,
  setFieldValue: SetFieldValue,
): (request: DefaultValueRequest) => void {
  return ({
    formName,
    componentType,
    name,
    existingValue,
    defaultValue,
    shouldTriggerSaveCallback = false,
  }) => {
    if (!blocked && existingValue === undefined && defaultValue !== undefined) {
      setFieldValue(formName, componentType, name, defaultValue, shouldTriggerSaveCallback);
    }
  };
}

/** The store's lifecycle: declared defaults and restored state, and the onStateUpdate listener. */
interface StoreLifecycle {
  /**
   * Adopt the declarations and initialState. Declared defaults are not a user change, so they do
   * not fire onStateUpdate: a saved default read from a half-streamed statement would come back
   * as initialState and stick.
   */
  initialize(
    store: Store,
    stateDeclarations: Record<string, unknown> | undefined,
    initialState: Record<string, unknown> | undefined,
  ): void;
  /** Fire onStateUpdate when the store changes; returns the unsubscribe. */
  listen(
    store: Store,
    onStateUpdate: () => ((state: Record<string, unknown>) => void) | undefined,
  ): () => void;
}

export function createStoreLifecycle(): StoreLifecycle {
  let initializing = false;
  let initKey: unknown = Symbol();
  let lastInitSnapshot: Record<string, unknown> | null = null;

  return {
    initialize(store, stateDeclarations, initialState) {
      if (!stateDeclarations && !initialState) return;
      const key = `${JSON.stringify(stateDeclarations)}::${JSON.stringify(initialState)}`;
      if (initKey === key) return;
      initKey = key;

      initializing = true;
      // Split initialState: $-prefixed keys are bindings, everything else is form state
      const bindingDefaults: Record<string, unknown> = {};
      if (initialState) {
        for (const [key, value] of Object.entries(initialState)) {
          if (key.startsWith("$")) {
            bindingDefaults[key] = value;
          } else {
            // Form state — restore as-is (preserves { value, componentType } wrapper)
            store.set(key, value);
          }
        }
      }
      store.initialize(stateDeclarations ?? {}, bindingDefaults);
      initializing = false;
    },

    listen(store, onStateUpdate) {
      lastInitSnapshot = store.getSnapshot();
      return store.subscribe(() => {
        const currentSnapshot = store.getSnapshot();
        if (initializing || currentSnapshot === lastInitSnapshot) return;
        lastInitSnapshot = null;
        onStateUpdate()?.(currentSnapshot);
      });
    },
  };
}
