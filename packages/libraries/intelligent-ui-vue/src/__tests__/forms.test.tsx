/**
 * The form logic in lib/controls.ts, compared with React's real Form and Input. This library has
 * neither yet, so the two here have only their logic: what they look like is not compared.
 */
import {
  createFormValidation,
  createLibrary,
  provideFormName,
  provideFormValidation,
} from "@openuidev/vue-lang";
import { beforeAll, expect, it } from "vitest";
import { computed, provide } from "vue";
import { definitions } from "../common/lib/definitions";
import { functions } from "../common/lib/functions";
import { bind } from "../lib/bind";
import {
  enterSubmit,
  FORM_ENTRY,
  useField,
  useFieldName,
  useFieldRules,
  useFormCheck,
  writtenVariables,
  type FormEntry,
} from "../lib/controls";
import { intelligentComponents } from "../lib/library";
import { onEdit } from "../vue/input";
import { act, readFields } from "./harness/page";
import { reference } from "./harness/reference";
import { draw, preload, settle, start } from "./harness/vue";

const Form = bind(definitions.Form, (p) => {
  const named = () => typeof p.props.children === "string";
  const content = () => (named() ? p.props.fields : p.props.children);
  const id = () =>
    (typeof p.props.children === "string" && p.props.children.trim().replace(/^\$+/, "")) ||
    p.statementId;
  const name = useFieldName(() => undefined, id, "Form");
  const entry: FormEntry = {
    fields: new Set(),
    variables: () => [...writtenVariables(content())],
    checks: new Set(),
    submits: new Set(),
  };
  provideFormValidation(createFormValidation());
  provideFormName(computed(name));
  provide(FORM_ENTRY, entry);
  const enter = (event: KeyboardEvent) => {
    if (event.key === "Enter" && (event.target as Element).localName === "input")
      enterSubmit(entry)?.();
  };
  return () => <div onKeydown={enter}>{p.renderNode(content())}</div>;
});

const Input = bind(definitions.Input, (p) => {
  const name = useFieldName(
    () => p.props.label,
    () => p.statementId,
    "Input",
  );
  const field = useField(name, () => p.props.value ?? "");
  const rules = useFieldRules(
    name,
    () => p.props.rules,
    () => field.value,
  );
  useFormCheck(() => true);
  const shown = () => String(field.value ?? "");
  const edit = onEdit((value) => {
    rules.clear();
    field.setValue(value);
  }, shown);
  return () => (
    <input
      value={shown()}
      aria-required={rules.required || undefined}
      aria-invalid={rules.error ? true : undefined}
      onInput={edit}
      onBlur={rules.check}
    />
  );
});

const library = createLibrary({
  root: "Col",
  components: [...intelligentComponents, Form, Input],
  functions,
});

const { header, cases } = reference("forms");
const clock = start(header.clock);
beforeAll(() => preload([]), 60_000);

it.each(cases)("$name", async ({ source, streaming, steps, after }) => {
  clock.set(header.clock);
  const view = draw(source, { streaming, library });
  await settle();
  const seen = [{ fields: readFields(view.host), events: view.events.splice(0) }];
  for (const step of steps) {
    if ("wait" in step) clock.set(clock.now() + step.wait);
    else if ("program" in step) view.stream(step.program, step.streaming ?? false);
    else await act(view.host, step);
    await settle();
    seen.push({ fields: readFields(view.host), events: view.events.splice(0) });
  }
  view.close();
  for (const [i, wanted] of after.entries())
    expect(seen[i], i ? JSON.stringify(steps[i - 1]) : "at first").toEqual(wanted);
  expect(view.warnings).toEqual([]);
});
