import { AppWindow, Blocks, Bot, Server, Smartphone, type LucideIcon } from "lucide-react";
import { Arrow, DiagramFrame, Label, Lane, Node, RowNode } from "./diagram-kit";

const clients: { title: string; library: string; icon: LucideIcon; keepCase?: boolean }[] = [
  { title: "Web app", library: "React, Svelte, Vue, Angular", icon: AppWindow },
  { title: "iOS APP", library: "SwiftUI views", icon: Smartphone, keepCase: true },
  { title: "Android app", library: "Jetpack Compose", icon: Smartphone },
];

const laneHeight = 185;
const laneGap = 10;

/** platforms/index: one backend prompt serves the web, iOS, and Android clients. */
export function PlatformsFlowDiagram() {
  const m = "platforms-flow";
  return (
    <DiagramFrame
      id={m}
      title="One backend prompt for every platform"
      description="Each app, on the web with React, Svelte, Vue, or Angular, on iOS with SwiftUI, and on Android with Jetpack Compose, exports the spec of its component library. Your backend builds one system prompt from the spec with generateSystemPrompt and sends it to any model. The model streams OpenUI Lang back, and your backend streams it to each client, which renders it with its own components."
      width={1020}
      height={3 * laneHeight + 2 * laneGap + 20}
      minWidth={640}
    >
      {clients.map((client, index) => {
        const y = 10 + index * (laneHeight + laneGap);
        return (
          <g key={client.title}>
            <Lane
              x={10}
              y={y}
              width={370}
              height={laneHeight}
              title={client.title}
              keepCase={client.keepCase}
            />
            <RowNode
              x={28}
              y={y + 50}
              width={334}
              height={56}
              icon={Blocks}
              title="Component library"
              line={client.library}
            />
            <RowNode
              x={28}
              y={y + 116}
              width={334}
              height={56}
              icon={client.icon}
              title="Renderer"
              line="Renders with your components"
            />

            {/* The spec goes to the backend; the stream comes back to the renderer. */}
            <Arrow marker={m} x1={366} y1={y + 78} x2={504} y2={y + 78} />
            <Label x={445} y={y + 66}>
              Spec
            </Label>
            <Arrow marker={m} x1={506} y1={y + 144} x2={368} y2={y + 144} />
            <Label x={445} y={y + 166}>
              OpenUI Lang
            </Label>
          </g>
        );
      })}

      <Node
        x={510}
        y={10}
        width={180}
        height={3 * laneHeight + 2 * laneGap}
        icon={Server}
        title="Your backend"
        lines={["generateSystemPrompt", "builds one prompt"]}
        footer="Your code"
      />
      <Node
        x={820}
        y={200}
        width={190}
        height={185}
        icon={Bot}
        title="Any model"
        lines={["OpenAI, Anthropic,", "and more"]}
      />

      <Arrow marker={m} x1={694} y1={267} x2={814} y2={267} />
      <Label x={755} y={255}>
        Prompt
      </Label>
      <Arrow marker={m} x1={816} y1={317} x2={696} y2={317} />
      <Label x={755} y={339}>
        OpenUI Lang
      </Label>
    </DiagramFrame>
  );
}
