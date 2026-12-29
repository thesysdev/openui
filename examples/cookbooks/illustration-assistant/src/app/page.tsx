"use client";

import { ThemeProvider } from "@openuidev/intelligent-ui-library";
import {
  AgentInterface,
  fetchLLM,
  identityMessageFormat,
  openAIReadableStreamAdapter,
  useSystemThemeMode,
} from "@openuidev/react-ui";
import { IllustrationAssistantMessage } from "../components/illustration-message";
import { library } from "../library";

const llm = fetchLLM({
  url: "/api/chat",
  streamAdapter: openAIReadableStreamAdapter(),
  messageFormat: identityMessageFormat,
});

// A custom AssistantMessage is needed because the stock GenUIAssistantMessage
// does not forward a toolProvider to the Renderer — the cloud artifact path is
// the only stock path that resolves Query() tools. For self-hosted hosts this
// is the one integration point: pass your tool function map here.
const components = {
  AssistantMessage: IllustrationAssistantMessage,
};

export default function Page() {
  const mode = useSystemThemeMode();
  return (
    <ThemeProvider mode={mode}>
      <AgentInterface
        llm={llm}
        componentLibrary={library}
        components={components}
        agentName="Illustration assistant"
      >
        <AgentInterface.Welcome
          title="What is a sheep?"
          description="Ask a question with numbers in it. The answer arrives as one generated page: prose, an illustration and a chart, each fetched mid-stream by the model's own tool calls."
        />
        <AgentInterface.Composer placeholder="Ask about sheep, or ask for a drawing…" />
      </AgentInterface>
    </ThemeProvider>
  );
}
