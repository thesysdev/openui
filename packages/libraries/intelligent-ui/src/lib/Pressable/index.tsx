"use client";

import { defineComponent, useIsStreaming } from "@openuidev/react-lang";
import { Pressable as PressableView } from "../../components/Pressable";
import { textOf } from "../../shared/text";
import { useRunAction } from "../controls";
import { PressableSchema } from "./schema";

export * from "./schema";

export const Pressable = defineComponent({
  name: "Pressable",
  props: PressableSchema,
  description: "Makes any content clickable, such as a tile or a swatch. Needs an action.",
  component: function PressableBinding({ props, renderNode }) {
    const run = useRunAction();
    const streaming = useIsStreaming();
    return (
      <PressableView
        onPress={(element) => run(textOf(element), props.action, false)}
        selected={props.selected}
        disabled={streaming || !props.action}
        padding={props.padding}
        background={props.background}
        radius={props.radius}
      >
        {renderNode(props.children)}
      </PressableView>
    );
  },
});
