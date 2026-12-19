"use client";

import {
  defineComponent,
  FormNameContext,
  FormValidationContext,
  useCreateFormValidation,
} from "@openuidev/react-lang";
import { useMemo, useRef } from "react";
import { Form as FormView } from "../../components/Form";
import {
  enterSubmit,
  FormEntryContext,
  useFieldName,
  writtenVariables,
  type FormEntry,
} from "../controls";
import { usePreviousKeys } from "../stepKeys";
import { FormSchema } from "./schema";

export * from "./schema";

const TEXT_TYPES = new Set(["text", "email", "number", "search", "tel", "url", "password"]);

/** Enter presses the nearest Form has taken, so a Form around it leaves them alone. */
const takenEnters = new WeakSet<Event>();

/**
 * Lays its children out freely, like a Col; the fields inside carry their own
 * labels and rules. A send inside (an @ToAssistant button) checks those rules
 * first and carries the form's values.
 */
export const Form = defineComponent({
  name: "Form",
  props: FormSchema,
  description:
    'Form([fields]) or Form("contact", [fields]) groups fields; their values go with any @ToAssistant inside, once every field\'s rules pass.',
  component: function FormBinding({ props, renderNode, statementId, componentId }) {
    const named = typeof props.children === "string";
    const content = named ? props.fields : props.children;
    // Without its "$" a form's name cannot take the place of a $variable in the store.
    const formId =
      (typeof props.children === "string" && props.children.trim().replace(/^\$+/, "")) ||
      statementId;
    const previousKeys = usePreviousKeys(formId ? undefined : componentId, "Form");
    const name = useFieldName(undefined, formId, "Form");
    const validation = useCreateFormValidation();
    const children = useRef(content);
    children.current = content;
    const entry = useMemo<FormEntry>(
      () => ({
        fields: new Set(),
        previousKeys: name === "Form" ? previousKeys : undefined,
        hiddenInStep: formId ? undefined : new Set(),
        variables: () => [...writtenVariables(children.current)],
        checks: new Set(),
        submits: new Set(),
      }),
      [formId, name, previousKeys],
    );
    return (
      <FormValidationContext.Provider value={validation}>
        <FormNameContext.Provider value={name}>
          <FormEntryContext.Provider value={entry}>
            <FormView
              key={componentId}
              onKeyDown={(event) => {
                const target = event.target as HTMLInputElement;
                if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                if (target.tagName !== "INPUT" || !TEXT_TYPES.has(target.type)) return;
                if (takenEnters.has(event.nativeEvent)) return;
                takenEnters.add(event.nativeEvent);
                const submit = enterSubmit(entry);
                if (!submit) return;
                event.preventDefault();
                submit();
              }}
            >
              {renderNode(content)}
            </FormView>
          </FormEntryContext.Provider>
        </FormNameContext.Provider>
      </FormValidationContext.Provider>
    );
  },
});
