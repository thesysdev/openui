"use client";

import { Label as RCLabel } from "@openuidev/react-components";
import { defineComponent } from "@openuidev/react-lang";
import { str } from "../../shared/text";
import { LabelSchema } from "./schema";

export * from "./schema";

export const Label = defineComponent({
  name: "Label",
  props: LabelSchema,
  description: "Field or group label.",
  component: ({ props }) => (
    <RCLabel className="openui-intelligent-label">{str(props.text)}</RCLabel>
  ),
});
