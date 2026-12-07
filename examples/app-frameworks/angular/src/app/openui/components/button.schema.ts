import { action } from "@openuidev/angular-lang";
import { z } from "zod/v4";

export const buttonSchema = z.object({
  label: z.string(),
  action: action().optional(),
  variant: z.enum(["primary", "secondary", "outline"]).optional(),
});

export const buttonSpec = {
  name: "Button",
  description:
    "A button that runs its action. Without an action it sends its label to the assistant. A primary button in a Form validates the form first.",
  props: buttonSchema,
};
