import {
  stopArtifactBuild,
  useArtifactStorage,
  useThread,
  type Message,
} from "@openuidev/react-headless";
import { parseArtifactReference } from "../cloud/CloudArtifact/artifactReference";
import { DASHBOARD_TOOL_NAMES } from "../cloud/dashboardTools";

/** The dashboard an edit names, once its arguments are complete: it runs only then. */
function editedId(args: string): unknown {
  try {
    return (JSON.parse(args) as { id?: unknown } | null)?.id;
  } catch {
    return undefined;
  }
}

/** The dashboards the running turn is building. Text after its tool calls means they've ended. */
export function buildingDashboards(messages: Message[]): string[] {
  const last = messages.filter((m) => m.role === "assistant" || m.role === "user").at(-1);
  if (last?.role !== "assistant") return [];
  const ids = (last.toolCalls ?? []).map(({ id, function: { name, arguments: args } }) => {
    if (!DASHBOARD_TOOL_NAMES.some((tool) => tool === name)) return undefined;
    const result = messages.find((m) => m.role === "tool" && m.toolCallId === id);
    return parseArtifactReference(result?.content)?.id ?? editedId(args);
  });
  return [...new Set(ids.filter((id): id is string => typeof id === "string"))];
}

/**
 * What a Stop button does: ends the reply, and the dashboards it was building. Not part of
 * `cancelMessage`, which also runs when the user switches threads: builds go on then.
 */
export function useStopMessage(): () => void {
  const cancelMessage = useThread((s) => s.cancelMessage);
  // Joined, so a streaming reply doesn't re-render the composer.
  const building = useThread((s) => (s.isRunning ? buildingDashboards(s.messages).join() : ""));
  const storage = useArtifactStorage();
  return () => {
    cancelMessage();
    if (!storage || !building) return;
    for (const id of building.split(",")) {
      stopArtifactBuild(storage, id).catch((error: unknown) =>
        console.error(`[OpenUI] Couldn't stop building dashboard ${id}`, error),
      );
    }
  };
}
