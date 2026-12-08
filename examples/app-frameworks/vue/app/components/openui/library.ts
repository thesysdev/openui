import { createLibrary, defineComponent } from "@openuidev/vue-lang";
import Button from "./Button.vue";
import Callout from "./Callout.vue";
import Card from "./Card.vue";
import Chart from "./Chart.vue";
import { definitions } from "./definitions";
import Form from "./Form.vue";
import Input from "./Input.vue";
import Row from "./Row.vue";
import Select from "./Select.vue";
import Stack from "./Stack.vue";
import Stat from "./Stat.vue";
import Table from "./Table.vue";
import Textarea from "./Textarea.vue";
import TextContent from "./TextContent.vue";

// The Renderer's library: each definition with its Vue view.
export const library = createLibrary({
  root: "Stack",
  components: [
    defineComponent({ ...definitions.Stack, component: Stack }),
    defineComponent({ ...definitions.Row, component: Row }),
    defineComponent({ ...definitions.Card, component: Card }),
    defineComponent({ ...definitions.TextContent, component: TextContent }),
    defineComponent({ ...definitions.Callout, component: Callout }),
    defineComponent({ ...definitions.Stat, component: Stat }),
    defineComponent({ ...definitions.Table, component: Table }),
    defineComponent({ ...definitions.Chart, component: Chart }),
    defineComponent({ ...definitions.Form, component: Form }),
    defineComponent({ ...definitions.Input, component: Input }),
    defineComponent({ ...definitions.Select, component: Select }),
    defineComponent({ ...definitions.Textarea, component: Textarea }),
    defineComponent({ ...definitions.Button, component: Button }),
  ],
});
