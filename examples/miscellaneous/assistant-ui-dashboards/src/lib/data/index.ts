import type { DataTool } from "@openuidev/server";
import { marketTools } from "./markets";
import { owidTools } from "./owid";

// The tools dashboards' Query() calls run through /api/interpreter.
export const dataTools: Record<string, DataTool> = { ...owidTools, ...marketTools };
