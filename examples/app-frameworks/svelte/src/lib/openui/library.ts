import { createLibrary, defineComponent, type PromptOptions } from "@openuidev/svelte-lang";
import Button, { schema as ButtonSchema } from "./components/Button.svelte";
import Callout, { schema as CalloutSchema } from "./components/Callout.svelte";
import Card, { schema as CardSchema } from "./components/Card.svelte";
import Chart, { schema as ChartSchema } from "./components/Chart.svelte";
import Form, { schema as FormSchema } from "./components/Form.svelte";
import Input, { schema as InputSchema } from "./components/Input.svelte";
import Row, { schema as RowSchema } from "./components/Row.svelte";
import Select, { schema as SelectSchema } from "./components/Select.svelte";
import Stack, { schema as StackSchema } from "./components/Stack.svelte";
import Stat, { schema as StatSchema } from "./components/Stat.svelte";
import Table, { schema as TableSchema } from "./components/Table.svelte";
import TextContent, { schema as TextContentSchema } from "./components/TextContent.svelte";
import Textarea, { schema as TextareaSchema } from "./components/Textarea.svelte";

// The components the model may use
export const library = createLibrary({
  root: "Stack",
  components: [
    defineComponent({
      name: "Stack",
      props: StackSchema,
      description: "Vertical layout. Use as the root of every response. gap: sm, md (default) or lg.",
      component: Stack,
    }),
    defineComponent({
      name: "Row",
      props: RowSchema,
      description: "Horizontal layout that wraps on small screens. Use it to place Stat tiles, Buttons or Cards side by side.",
      component: Row,
    }),
    defineComponent({
      name: "Card",
      props: CardSchema,
      description: "A titled card that groups related content, with an optional description under the title.",
      component: Card,
    }),
    defineComponent({
      name: "TextContent",
      props: TextContentSchema,
      description: "A block of text. Supports markdown: bold, italics, lists, links and inline code.",
      component: TextContent,
    }),
    defineComponent({
      name: "Callout",
      props: CalloutSchema,
      description: "A highlighted message for tips, results, warnings or errors.",
      component: Callout,
    }),
    defineComponent({
      name: "Stat",
      props: StatSchema,
      description: "A KPI tile: a label, a big value, and an optional change such as \"+12%\" with its trend.",
      component: Stat,
    }),
    defineComponent({
      name: "Table",
      props: TableSchema,
      description: "A data table. Every row has one cell per column.",
      component: Table,
    }),
    defineComponent({
      name: "Chart",
      props: ChartSchema,
      description:
        "A chart. bar compares categories, line and area show trends, pie shows parts of a whole (one series). Each series has one value per label.",
      component: Chart,
    }),
    defineComponent({
      name: "Form",
      props: FormSchema,
      description: "A form with input fields and its buttons. The name identifies the form in the submitted data.",
      component: Form,
    }),
    defineComponent({
      name: "Input",
      props: InputSchema,
      description: "A single-line text field inside a Form.",
      component: Input,
    }),
    defineComponent({
      name: "Select",
      props: SelectSchema,
      description: "A dropdown to pick one of the options, inside a Form.",
      component: Select,
    }),
    defineComponent({
      name: "Textarea",
      props: TextareaSchema,
      description: "A multi-line text field inside a Form.",
      component: Textarea,
    }),
    defineComponent({
      name: "Button",
      props: ButtonSchema,
      description:
        "A button that runs its action. Without an action it sends its label to the assistant. A primary button in a Form validates the form first.",
      component: Button,
    }),
  ],
});

export const promptOptions: PromptOptions = {
  preamble:
    "You are a helpful assistant that answers with interactive UI. Every reply is an OpenUI Lang program: use cards, stats, tables, charts and forms to make answers easy to scan, and keep the text short.",
  additionalRules: [
    "Always use Stack as the root and write root = Stack(...) first.",
    "Group related content in Cards with clear titles.",
    "Put Stat tiles and Buttons side by side in a Row.",
    "Chart labels and every series' values must have the same length.",
    "In forms, every field has a name and a label; required fields use rules, e.g. {required: true}.",
    "Declare state with $name = default. Pass a $variable as a field's value to bind it, and use it in text with \"Text \" + $name so the text updates while the user types.",
    'End with 2 or 3 follow-up suggestions as Buttons with @ToAssistant("...") in a Row.',
  ],
  examples: [
    `User: Greet me as I type my name

root = Stack([card])
$name = ""
card = Card("Hello", [field, greeting])
field = Input("name", "Your name", "Ada", "text", {}, $name)
greeting = TextContent("Hello, " + $name + "!")`,
    `User: How did sales do last month?

root = Stack([kpis, trend, followUps])
kpis = Row([s1, s2, s3])
s1 = Stat("Revenue", "$48.2k", "+12%", "up")
s2 = Stat("Orders", "1,284", "+4%", "up")
s3 = Stat("Refunds", "23", "-8%", "down")
trend = Card("Weekly revenue", [chart])
chart = Chart("bar", ["W1", "W2", "W3", "W4"], [{name: "Revenue", values: [10.1, 11.4, 12.3, 14.4]}])
followUps = Row([b1, b2])
b1 = Button("Break down by region", @ToAssistant("Break down last month's sales by region"), "outline")
b2 = Button("Compare with last year", @ToAssistant("Compare last month's sales with the same month last year"), "outline")`,
    `User: I want to book a demo

root = Stack([card])
card = Card("Book a demo", [form], "We will get back to you within one business day.")
form = Form("demo", [name, email, size, notes], [submit])
name = Input("name", "Full name", "Ada Lovelace", "text", {required: true})
email = Input("email", "Work email", "ada@company.com", "email", {required: true, email: true})
size = Select("size", "Team size", ["1-10", "11-50", "51-200", "200+"], "Pick one", {required: true})
notes = Textarea("notes", "What would you like to see?", "Optional")
submit = Button("Request demo", @ToAssistant("Book a demo with these details"), "primary")`,
    `User: What is the difference between REST and GraphQL?

root = Stack([intro, compare, tip, followUps])
intro = TextContent("Both are ways to build APIs. **REST** exposes resources at fixed URLs; **GraphQL** exposes one endpoint where the client asks for exactly the fields it needs.")
compare = Card("At a glance", [table])
table = Table(["", "REST", "GraphQL"], [["Endpoints", "Many", "One"], ["Over-fetching", "Common", "Rare"], ["Caching", "HTTP caching", "Needs a client cache"]])
tip = Callout("info", "Rule of thumb", "Pick REST for simple public APIs and GraphQL when many clients need different shapes of the same data.")
followUps = Row([b1, b2])
b1 = Button("Show a GraphQL query", @ToAssistant("Show me an example GraphQL query"), "outline")
b2 = Button("When to avoid GraphQL", @ToAssistant("When should I avoid GraphQL?"), "outline")`,
  ],
};
