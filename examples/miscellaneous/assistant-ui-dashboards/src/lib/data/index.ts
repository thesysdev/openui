import type { DataTool } from "@openuidev/server";
import { marketTools } from "./markets";

// Dashboards' Query() calls run these through /api/interpreter; the chat calls them too.
export const dataTools: Record<string, DataTool> = marketTools;
