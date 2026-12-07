import { buttonSpec } from "./components/button.schema.ts";
import { calloutSpec } from "./components/callout.schema.ts";
import { cardSpec } from "./components/card.schema.ts";
import { chartSpec } from "./components/chart.schema.ts";
import { formSpec } from "./components/form.schema.ts";
import { inputSpec } from "./components/input.schema.ts";
import { rowSpec } from "./components/row.schema.ts";
import { selectSpec } from "./components/select.schema.ts";
import { stackSpec } from "./components/stack.schema.ts";
import { statSpec } from "./components/stat.schema.ts";
import { tableSpec } from "./components/table.schema.ts";
import { textareaSpec } from "./components/textarea.schema.ts";
import { textContentSpec } from "./components/text-content.schema.ts";

// Every component spec in prompt order; the server builds the prompt from these (no Angular views).
export const componentSpecs = [
  stackSpec,
  rowSpec,
  cardSpec,
  textContentSpec,
  calloutSpec,
  statSpec,
  tableSpec,
  chartSpec,
  formSpec,
  inputSpec,
  selectSpec,
  textareaSpec,
  buttonSpec,
];
