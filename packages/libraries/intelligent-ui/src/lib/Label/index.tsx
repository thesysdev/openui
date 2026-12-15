"use client";

import { Label as RCLabel } from "@openuidev/react-components";
import { defineComponent } from "@openuidev/react-lang";
import clsx from "clsx";
import { labelStyles } from "../../components/Label/label.styles";
import { str } from "../../shared/text";
import { LabelSchema } from "./schema";

export * from "./schema";

export const Label = defineComponent({
  name: "Label",
  props: LabelSchema,
  description: "Field or group label.",
  component: ({ props }) => (
    <RCLabel className={clsx(labelStyles.root, "openui-intelligent-label")}>
      {str(props.text)}
    </RCLabel>
  ),
});
