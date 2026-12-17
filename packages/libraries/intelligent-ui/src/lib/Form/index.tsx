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

/**
 * Lays its children out freely, like a Col; the fields inside carry their own
 * labels and rules. A send inside (an @ToAssistant button) checks those rules
 * first and carries the form's values.
 */
export const Form = defineComponent({
  name: "Form",
  props: FormSchema,
  description:
    "Groups fields; their values go with any @ToAssistant inside, once every field's rules pass.",
  component: function FormBinding({ props, renderNode, statementId, componentId }) {
    const previousKeys = usePreviousKeys(statementId ? undefined : componentId, "Form");
    const name = useFieldName(undefined, statementId, "Form");
    const validation = useCreateFormValidation();
    const children = useRef(props.children);
    children.current = props.children;
    const entry = useMemo<FormEntry>(
      () => ({
        fields: new Set(),
        previousKeys: name === "Form" ? previousKeys : undefined,
        hiddenInStep: statementId ? undefined : new Set(),
        variables: () => [...writtenVariables(children.current)],
        checks: new Set(),
        submits: new Set(),
      }),
      [statementId, name, previousKeys],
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
                const submit = enterSubmit(entry);
                if (!submit) return;
                event.preventDefault();
                submit();
              }}
            >
              {renderNode(props.children)}
            </FormView>
          </FormEntryContext.Provider>
        </FormNameContext.Provider>
      </FormValidationContext.Provider>
    );
  },
});
