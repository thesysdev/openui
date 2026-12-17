import type { DataTool } from "@openuidev/server";
import { marketTools } from "./markets";
import { owidTools } from "./owid";

// The tools dashboards load their data from. Each Query() in a dashboard calls one of these
// through /api/interpreter, every time the dashboard is opened.
export const dataTools: Record<string, DataTool> = { ...owidTools, ...marketTools };
