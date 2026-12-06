import { z } from "zod/v4";
import { action, createLibrary, defineComponent, reactive } from "../../lib/index.js";
import BoundField from "./BoundField.svelte";
import Box from "./Box.svelte";
import Defaulted from "./Defaulted.svelte";
import Field from "./Field.svelte";
import Group from "./Group.svelte";
import LegacyField from "./LegacyField.svelte";
import { liveSchema } from "./live.schema.js";
import Live from "./Live.svelte";
import Probe from "./Probe.svelte";
import Rows from "./Rows.svelte";
import Setter from "./Setter.svelte";
import Thrower from "./Thrower.svelte";
import Wrap from "./Wrap.svelte";

export const library = createLibrary({
  root: "Box",
  components: [
    defineComponent({
      name: "Box",
      props: z.object({ label: z.string().optional(), children: z.array(z.any()).optional() }),
      description: "A box",
      component: Box,
    }),
    defineComponent({
      name: "Wrap",
      props: z.object({ children: z.array(z.any()).optional() }),
      description: "Wraps the context's triggerAction",
      component: Wrap,
    }),
    defineComponent({
      name: "Probe",
      props: z.object({ label: z.string(), action: action().optional() }),
      description: "A button",
      component: Probe,
    }),
    defineComponent({
      name: "Field",
      props: z.object({ name: z.string(), value: reactive(z.string().optional()) }),
      description: "A text input",
      component: Field,
    }),
    defineComponent({
      name: "BoundField",
      props: z.object({ name: z.string(), value: reactive(z.string().optional()) }),
      description: "A text input bound with bind:value",
      component: BoundField,
    }),
    defineComponent({
      name: "Group",
      props: z.object({ name: z.string(), children: z.array(z.any()) }),
      description: "A named form",
      component: Group,
    }),
    defineComponent({
      name: "LegacyField",
      props: z.object({ name: z.string(), initial: z.string().optional() }),
      description: "A 0.4-style text input",
      component: LegacyField,
    }),
    defineComponent({
      name: "Live",
      props: liveSchema,
      description: "Shows the context fields",
      component: Live,
    }),
    defineComponent({
      name: "Defaulted",
      props: z.object({ name: z.string(), initial: z.string().optional() }),
      description: "Persists a default value",
      component: Defaulted,
    }),
    defineComponent({
      name: "Setter",
      props: z.object({ target: z.string(), value: z.any(), version: z.number().optional() }),
      description: "Writes a store key from an effect",
      component: Setter,
    }),
    defineComponent({
      name: "Thrower",
      props: z.object({
        label: z.string(),
        fail: z.boolean().optional(),
        effectFail: z.boolean().optional(),
        failOnState: z.string().optional(),
        failWhileStreaming: z.boolean().optional(),
        cleanupFail: z.boolean().optional(),
      }),
      description: "Throws while fail is true",
      component: Thrower,
    }),
    defineComponent({
      name: "Rows",
      props: z.object({ rows: z.any() }),
      description: "Lists its rows",
      component: Rows,
    }),
  ],
});
