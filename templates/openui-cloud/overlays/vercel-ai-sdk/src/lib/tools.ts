import { executeGetWeather, getWeatherTool } from "@/lib/tools/get-weather";
import {
  executeSearchImages,
  executeSearchWeb,
  searchImagesTool,
  searchWebTool,
} from "@/lib/tools/search";
import { tool } from "ai";
import { z } from "zod";

const searchQuery = z.object({
  query: z.string().trim().min(1).describe("What to search for."),
});

export const appTools = {
  get_weather: tool({
    description: getWeatherTool.description,
    inputSchema: z.object({
      location: z.string().trim().min(1).describe("City or place name, e.g. Berlin."),
    }),
    execute: ({ location }, { abortSignal }) =>
      executeGetWeather(JSON.stringify({ location }), {
        signal: abortSignal,
      }),
  }),
  search_web: tool({
    description: searchWebTool.description,
    inputSchema: searchQuery,
    execute: ({ query }, { abortSignal }) =>
      executeSearchWeb(JSON.stringify({ query }), { signal: abortSignal }),
  }),
  search_images: tool({
    description: searchImagesTool.description,
    inputSchema: searchQuery,
    execute: ({ query }, { abortSignal }) =>
      executeSearchImages(JSON.stringify({ query }), { signal: abortSignal }),
  }),
} as const;

export const appToolNames = new Set(Object.keys(appTools));
