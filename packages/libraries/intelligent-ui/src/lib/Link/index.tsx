"use client";

import { defineComponent } from "@openuidev/react-lang";
import { Link as LinkView } from "../../components/Link";
import { str } from "../../shared/text";
import { LinkSchema } from "./schema";

export * from "./schema";

// The view adds its own ↗, so a trailing arrow in the text would show twice.
const TRAILING_ARROW = /\s*(?:→|↗|➜|➔|⟶|»|->)\s*$/;

export const Link = defineComponent({
  name: "Link",
  props: LinkSchema,
  description: "Opens an http(s) URL in a new tab.",
  component: ({ props }) => (
    <LinkView url={str(props.url)}>{str(props.text).replace(TRAILING_ARROW, "")}</LinkView>
  ),
});
