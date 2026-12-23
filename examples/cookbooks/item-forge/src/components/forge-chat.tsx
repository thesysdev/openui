"use client";

import { ThemeProvider, library } from "@openuidev/intelligent-ui-library";
import {
  AgentInterface,
  fetchLLM,
  useSystemThemeMode,
  vercelAIAdapter,
  vercelAIMessageFormat,
} from "@openuidev/react-ui";
import { forgeArtifactRenderer } from "../forge-artifact";
import { localStorageChat } from "../lib/local-storage";

const { llm, storage } = localStorageChat(
  fetchLLM({
    url: "/api/chat",
    streamAdapter: vercelAIAdapter(),
    messageFormat: vercelAIMessageFormat,
  }),
  "openui-item-forge",
);

const artifactRenderers = [forgeArtifactRenderer];

const starters = [
  {
    displayText: "Forge a mana crystal",
    prompt: "Forge a tall faceted mana crystal for my RPG, glowing teal.",
  },
  {
    displayText: "Build a treasure chest",
    prompt: "Build a sturdy treasure chest with iron bands.",
  },
  {
    displayText: "Make a low-poly tree",
    prompt: "Make a low-poly tree for a forest level.",
  },
];

export default function ForgeChat() {
  const mode = useSystemThemeMode();

  return (
    <div className="forge-app">
      <ThemeProvider mode={mode}>
        <AgentInterface
          llm={llm}
          storage={storage}
          componentLibrary={library}
          artifactRenderers={artifactRenderers}
          agentName="Item Forge"
          theme={{ mode }}
          starterVariant="short"
          starters={starters}
        >
          <AgentInterface.Welcome
            title="Item Forge"
            description="Describe a game prop and Item Forge builds it with Bob: a preview render, watertight checks, and a GLB you can inspect in 3D and download."
          />
          <AgentInterface.Composer placeholder="Describe a game prop…" />
        </AgentInterface>
      </ThemeProvider>
    </div>
  );
}
