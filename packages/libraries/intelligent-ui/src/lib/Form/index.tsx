"use client";

import {
  defineComponent,
  FormNameContext,
  FormValidationContext,
  useCreateFormValidation,
} from "@openuidev/react-lang";
import { useMemo, useRef } from "react";
import { Form as FormView } from "../../components/Form";
import { FormEntryContext, useFieldName, writtenVariables, type FormEntry } from "../controls";
import { FormSchema } from "./schema";

export * from "./schema";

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
  component: function FormBinding({ props, renderNode, statementId }) {
    const name = useFieldName(undefined, statementId, "Form");
    const validation = useCreateFormValidation();
    const children = useRef(props.children);
    children.current = props.children;
    const entry = useMemo<FormEntry>(
      () => ({
        fields: new Set(),
        variables: () => [...writtenVariables(children.current)],
        checks: new Set(),
      }),
      [],
    );
    return (
      <FormValidationContext.Provider value={validation}>
        <FormNameContext.Provider value={name}>
          <FormEntryContext.Provider value={entry}>
            <FormView>{renderNode(props.children)}</FormView>
          </FormEntryContext.Provider>
        </FormNameContext.Provider>
      </FormValidationContext.Provider>
    );
  },
});
