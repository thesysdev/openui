import type { DataTool } from "@openuidev/server";
import { marketTools } from "./markets";
import { owidTools } from "./owid";

// Dashboards' Query() calls run these through /api/interpreter; the chat calls them too.
export const dataTools: Record<string, DataTool> = { ...owidTools, ...marketTools };
