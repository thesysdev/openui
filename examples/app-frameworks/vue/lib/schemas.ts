import { action } from "@openuidev/vue-lang";
import { z } from "zod/v4";

export const TextContentSchema = z.object({ text: z.string() });

export const ButtonSchema = z.object({ label: z.string(), action: action().optional() });

export const ChartSchema = z.object({
  title: z.string(),
  type: z.enum(["bar", "line", "pie", "doughnut"]),
  labels: z.array(z.string()),
  values: z.array(z.number()),
  datasetLabel: z.string().optional(),
});

export const CardSchema = z.object({
  title: z.string(),
  children: z.array(z.union([TextContentSchema, ButtonSchema, ChartSchema])),
});

export const StackSchema = z.object({
  children: z.array(z.union([CardSchema, TextContentSchema, ButtonSchema, ChartSchema])),
});
