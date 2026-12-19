"use client";

import { defineComponent } from "@openuidev/react-lang";
import { YouTube as YouTubeView } from "../../components/YouTube";
import { str } from "../../shared/text";
import { YouTubeSchema } from "./schema";

export * from "./schema";

export const YouTube = defineComponent({
  name: "YouTube",
  props: YouTubeSchema,
  description:
    "Embedded YouTube video by an id or URL the user or a tool gave; never invent or recall an id. Without one, use no YouTube: say what to search for.",
  component: ({ props }) => <YouTubeView video={str(props.video)} title={str(props.title)} />,
});
