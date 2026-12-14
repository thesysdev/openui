// Schemas the SFC fixtures import their props type from.
import { z } from "zod/v4";

export const GreetingSchema = z.object({
  name: z.string(),
  mood: z.enum(["happy", "excited"]).optional(),
});

export const PanelSchema = z.object({
  title: z.string(),
  children: z.array(z.any()),
});
