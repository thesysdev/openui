import {
  Database,
  MessageSquare,
  PanelsTopLeft,
  Server,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type { ReactNode } from "react";
import { Arrow, DiagramFrame, Label, Lane, Node } from "./diagram-kit";

type Box = "chat" | "agent" | "generator" | "renderer" | "tools" | "interpreter";
type Step = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

/** What each guide covers. The rest of the figure is dimmed on its page. */
const FOCUS = {
  create: { covers: "steps 1 to 3", parts: ["chat", "agent", "generator", 1, 2, 3] },
  edit: { covers: "steps 1 to 3", parts: ["chat", "agent", "generator", 1, 2, 3] },
  data: { covers: "steps 6 to 9", parts: ["tools", "interpreter", 6, 7, 8, 9] },
  render: { covers: "steps 5, 6 and 9", parts: ["chat", "renderer", 5, 6, 9] },
} satisfies Record<string, { covers: string; parts: (Box | Step)[] }>;

/** A box, or an arrow with its label: dimmed when the page is about something else. */
function Part({ lit, children }: { lit: boolean; children: ReactNode }) {
  return <g opacity={lit ? undefined : 0.28}>{children}</g>;
}

/** A numbered badge followed by an arrow label, centred on x. */
function StepLabel({
  x,
  y,
  n,
  code,
  solid,
  anchor = "middle",
  children,
}: {
  x: number;
  y: number;
  n: Step;
  code?: boolean;
  /** Fill the badge, for a step the page covers. */
  solid?: boolean;
  anchor?: "start" | "middle";
  children: string;
}) {
  // Approximate width of the label text: mono 13px, uppercase labels are tracked wider.
  const textWidth = children.length * (code ? 7.9 : 9.3);
  const total = 20 + 6 + textWidth;
  const left = anchor === "middle" ? x - total / 2 : x;
  const cx = left + 10;
  return (
    <g>
      <circle
        cx={cx}
        cy={y - 4.5}
        r={10}
        className={
          solid
            ? "fill-fd-foreground stroke-fd-foreground"
            : "fill-fd-background stroke-fd-muted-foreground"
        }
        strokeWidth={1.25}
      />
      <text
        x={cx}
        y={y}
        textAnchor="middle"
        className={`font-mono text-[11.5px] font-semibold ${
          solid ? "fill-fd-background" : "fill-fd-muted-foreground"
        }`}
      >
        {n}
      </text>
      <Label x={left + 26} y={y} anchor="start" code={code}>
        {children}
      </Label>
    </g>
  );
}

const PLAIN_STEPS =
  "1. The user asks for a dashboard in the chat, and the agent on your server receives the message. 2. The agent asks OpenUI for the dashboard, and OpenUI's generator starts building it. The generator first asks your server to run your data tools, as the signed-in user, to see real data. 3. OpenUI returns a response once the dashboard is saved or failed. 4. The agent returns the response as the tool result. 5. The chat passes the result to the renderer. 6. The renderer sends the dashboard's queries to your server. 7. A generated script runs in OpenUI's JS interpreter. 8. The script calls your data tools on your server. 9. The results return to the renderer.";

const CODE_STEPS =
  "1. The user asks for a dashboard in the chat, and the agent on your server receives the message. 2. The agent's create_dashboard or edit_dashboard tool calls dashboards.create() or dashboards.edit(), and OpenUI's generator starts building the dashboard. The generator first asks your server to run your data tools, with the creator's context, to see real data. 3. The call returns a response once the dashboard is saved or failed. 4. The agent returns the response as the tool result. 5. The chat passes the result to LiveArtifactRenderer. 6. The dashboard's Query() calls go to the interpreter route on your server. 7. A generated script runs in OpenUI's JS interpreter. 8. The script calls your data tools on your server. 9. The results return to the renderer.";

/**
 * How a dashboard is generated, rendered, and loads its data. dashboards/how-it-works shows all of
 * it in plain words; each guide passes `focus` to single out the part it covers, with code names.
 */
export function DashboardFlowDiagram({ focus }: { focus?: keyof typeof FOCUS }) {
  const m = focus ? `dashboard-flow-${focus}` : "dashboard-flow";
  const parts: (Box | Step)[] | undefined = focus && FOCUS[focus].parts;
  const lit = (part: Box | Step) => !parts || parts.includes(part);
  const solid = (step: Step) => Boolean(parts?.includes(step));
  return (
    <DiagramFrame
      id={m}
      title="How dashboards work"
      description={focus ? `This page covers ${FOCUS[focus].covers}. ${CODE_STEPS}` : PLAIN_STEPS}
      width={1020}
      height={520}
      minWidth={640}
    >
      <Lane x={10} y={10} width={250} height={480} title="Browser" />
      <Lane x={380} y={10} width={250} height={480} title="Your server" />
      <Lane x={790} y={10} width={220} height={480} title="OpenUI" />

      <Part lit={lit("chat")}>
        <Node
          x={30}
          y={60}
          width={210}
          height={170}
          icon={MessageSquare}
          title="Chat"
          lines={["The user asks", focus === "edit" ? "for a change" : "for a dashboard"]}
        />
      </Part>
      <Part lit={lit("agent")}>
        <Node
          x={400}
          y={60}
          width={210}
          height={170}
          icon={Server}
          title="Agent"
          lines={
            focus === "create"
              ? ["create_dashboard", "tool"]
              : focus === "edit"
                ? ["edit_dashboard", "tool"]
                : focus
                  ? ["create_dashboard", "and edit_dashboard", "tools"]
                  : ["Asks for dashboards", "and changes"]
          }
        />
      </Part>
      <Part lit={lit("generator")}>
        <Node
          x={810}
          y={60}
          width={180}
          height={170}
          icon={Sparkles}
          title="Generator"
          lines={
            focus === "edit"
              ? ["Changes only", "what the prompt", "describes"]
              : ["Calls your tools,", "then builds from", "your library"]
          }
          highlight
        />
      </Part>
      <Part lit={lit("renderer")}>
        <Node
          x={30}
          y={300}
          width={210}
          height={170}
          icon={PanelsTopLeft}
          title={focus ? "LiveArtifactRenderer" : "Renderer"}
          lines={["Renders the", "dashboard"]}
          codeTitle={Boolean(focus)}
        />
      </Part>
      <Part lit={lit("tools")}>
        <Node
          x={400}
          y={300}
          width={210}
          height={170}
          icon={Database}
          title="Data tools"
          lines={focus ? ["/api/interpreter", "runs your tools"] : ["Load your data"]}
        />
      </Part>
      <Part lit={lit("interpreter")}>
        <Node
          x={810}
          y={300}
          width={180}
          height={170}
          icon={ShieldCheck}
          title="JS interpreter"
          lines={["Runs the", "generated", "scripts"]}
          highlight
        />
      </Part>

      {/* Chat and agent. */}
      <Part lit={lit(1)}>
        <Arrow marker={m} x1={244} y1={120} x2={394} y2={120} />
        <StepLabel x={320} y={108} n={1} solid={solid(1)}>
          Message
        </StepLabel>
      </Part>
      <Part lit={lit(4)}>
        <Arrow marker={m} x1={396} y1={170} x2={246} y2={170} />
        <StepLabel x={320} y={192} n={4} solid={solid(4)}>
          Tool result
        </StepLabel>
      </Part>

      {/* Agent and generator. */}
      <Part lit={lit(2)}>
        <Arrow marker={m} x1={614} y1={120} x2={804} y2={120} />
        <StepLabel x={710} y={108} n={2} solid={solid(2)} code={Boolean(focus)}>
          {!focus
            ? "Request"
            : focus === "create"
              ? "create()"
              : focus === "edit"
                ? "edit()"
                : "create() / edit()"}
        </StepLabel>
      </Part>
      <Part lit={lit(3)}>
        <Arrow marker={m} x1={806} y1={170} x2={616} y2={170} />
        <StepLabel x={710} y={192} n={3} solid={solid(3)}>
          Response
        </StepLabel>
      </Part>

      {/* The chat passes the tool result to the renderer. */}
      <Part lit={lit(5)}>
        <Arrow marker={m} x1={135} y1={234} x2={135} y2={294} />
        <StepLabel x={147} y={270} n={5} solid={solid(5)} anchor="start">
          Result
        </StepLabel>
      </Part>

      {/* Renderer and the interpreter route on your server. */}
      <Part lit={lit(6)}>
        <Arrow marker={m} x1={244} y1={360} x2={394} y2={360} />
        <StepLabel x={320} y={348} n={6} solid={solid(6)} code={Boolean(focus)}>
          {focus ? "Query()" : "Query"}
        </StepLabel>
      </Part>
      <Part lit={lit(9)}>
        <Arrow marker={m} x1={396} y1={410} x2={246} y2={410} />
        <StepLabel x={320} y={432} n={9} solid={solid(9)}>
          Results
        </StepLabel>
      </Part>

      {/* Your server and the JS interpreter: scripts run there and call your tools back. */}
      <Part lit={lit(7)}>
        <Arrow marker={m} x1={614} y1={360} x2={804} y2={360} />
        <StepLabel x={710} y={348} n={7} solid={solid(7)}>
          Run script
        </StepLabel>
      </Part>
      <Part lit={lit(8)}>
        <Arrow marker={m} x1={806} y1={410} x2={616} y2={410} />
        <StepLabel x={710} y={432} n={8} solid={solid(8)}>
          Tool calls
        </StepLabel>
      </Part>
    </DiagramFrame>
  );
}
