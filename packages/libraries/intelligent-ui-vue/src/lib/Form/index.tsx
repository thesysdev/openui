import { createFormValidation, provideFormName, provideFormValidation } from "@openuidev/vue-lang";
import { computed, provide } from "vue";
import { definitions } from "../../common/lib/definitions";
import { form } from "../../components/Form/Form";
import { bind } from "../bind";
import {
  enterSubmit,
  FORM_ENTRY,
  useFieldName,
  writtenVariables,
  type FormEntry,
} from "../controls";

const TEXT_TYPES = new Set(["text", "email", "number", "search", "tel", "url", "password"]);

/** Enter presses the nearest Form has taken, so a Form around it leaves them alone. */
const takenEnters = new WeakSet<Event>();

/**
 * Lays its children out freely, like a Col; the fields inside carry their own labels and rules. A
 * send inside (an @ToAssistant button) checks those rules first and carries the form's values.
 */
export const Form = bind(definitions.Form, (p) => {
  const content = () => (typeof p.props.children === "string" ? p.props.fields : p.props.children);
  // Without its "$" a form's name cannot take the place of a $variable in the store.
  const id = () =>
    (typeof p.props.children === "string" && p.props.children.trim().replace(/^\$+/, "")) ||
    p.statementId;
  const name = useFieldName(
    () => undefined,
    id,
    () => "Form",
  );
  const entry: FormEntry = {
    fields: new Set(),
    variables: () => [...writtenVariables(content())],
    checks: new Set(),
    submits: new Set(),
    keydown: (event) => {
      const field = event.target as HTMLInputElement;
      if (event.key !== "Enter" || event.isComposing) return;
      if (field.tagName !== "INPUT" || !TEXT_TYPES.has(field.type)) return;
      if (takenEnters.has(event)) return;
      takenEnters.add(event);
      const submit = enterSubmit(entry);
      if (!submit) return;
      event.preventDefault();
      submit();
    },
  };
  provideFormValidation(createFormValidation());
  provideFormName(computed(name));
  provide(FORM_ENTRY, entry);
  return () => form(entry.keydown, p.renderNode(content()));
});
