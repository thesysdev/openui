import {
  BookOpenCheck,
  Bot,
  Code2,
  MonitorSmartphone,
  Package,
  PlugZap,
  Server,
  Sparkles,
  Wrench,
} from "lucide-react";
import type { ComponentType } from "react";

/** Official and community projects built around OpenUI, shown on /demos and /docs/integrations. */

export type ProjectStatus = "Official" | "Community";

export interface ProjectLink {
  label: string;
  href: string;
  external?: boolean;
}

export interface ProjectItem {
  name: string;
  description: string;
  /** Shown as a tag, except "App", which every community project is unless noted. */
  type: string;
  status: ProjectStatus;
  /** Shown with a "Featured" tag. */
  featured?: boolean;
  accent: "blue" | "green" | "purple" | "orange" | "slate";
  icon: ComponentType<{ className?: string; strokeWidth?: number }>;
  /** A capture of the project's live site, under /public. Shown on the Demos page. */
  screenshot?: string;
  links: ProjectLink[];
}

export const labProjects: ProjectItem[] = [
  {
    name: "Curio",
    description:
      "An open-source reading companion that uses OpenUI generative UI to explore words and phrases without leaving the text.",
    type: "App",
    status: "Community",
    accent: "green",
    icon: MonitorSmartphone,
    screenshot: "/community-projects/curio.jpg",
    links: [
      { label: "GitHub", href: "https://github.com/JoseEstevez520/curio", external: true },
      { label: "Website", href: "https://curio-landing-phi.vercel.app", external: true },
    ],
  },
  {
    name: "OpenUI Forge",
    description:
      "A coding-assistant toolkit for generating and wiring OpenUI integrations across common AI stacks.",
    type: "Tool",
    status: "Community",
    accent: "purple",
    icon: Wrench,
    screenshot: "/community-projects/openui-forge.jpg",
    links: [
      { label: "GitHub", href: "https://github.com/OthmanAdi/openui-forge", external: true },
      { label: "Website", href: "https://spruce-prism-8yya.here.now/", external: true },
    ],
  },
  {
    name: "GAIA",
    description:
      "A proactive personal AI assistant for inboxes, calendars, tools, and workflows built with OpenUI.",
    type: "App",
    status: "Community",
    accent: "green",
    icon: Bot,
    screenshot: "/community-projects/gaia.jpg",
    links: [
      { label: "GitHub", href: "https://github.com/theexperiencecompany/gaia", external: true },
      { label: "Website", href: "https://heygaia.io/", external: true },
    ],
  },
  {
    name: "Noetic",
    description:
      "An agent framework integration for returning OpenUI interfaces through a streaming output codec, durable surface layer, and transport.",
    type: "Framework",
    status: "Community",
    accent: "orange",
    icon: Sparkles,
    links: [
      {
        label: "Docs",
        href: "https://noetic.tools/docs/framework/generative-ui",
        external: true,
      },
    ],
  },
  {
    name: "Field Theory UI",
    description:
      "A local-first web interface for exploring X/Twitter bookmarks with OpenUI-powered interactive dashboards.",
    type: "App",
    status: "Community",
    accent: "green",
    icon: MonitorSmartphone,
    links: [
      { label: "GitHub", href: "https://github.com/Gitmaxd/field-theory-ui", external: true },
    ],
  },
  {
    name: "Open WebUI Plugin",
    description: "Bring OpenUI-rendered interactive responses into Open WebUI chat workflows.",
    type: "Plugin",
    status: "Official",
    accent: "blue",
    icon: PlugZap,
    links: [
      { label: "GitHub", href: "https://github.com/thesysdev/openwebui-plugin", external: true },
      {
        label: "Guide",
        href: "https://openwebui.com/posts/generative_ui_plugin_for_open_webui_6c017d62",
        external: true,
      },
      { label: "Open", href: "https://github.com/open-webui/open-webui", external: true },
    ],
  },
  {
    name: "Ollama Integration",
    description:
      "Use OpenUI with local Ollama models through an OpenAI-compatible route or an Open WebUI workflow.",
    type: "Guide",
    status: "Community",
    featured: true,
    accent: "green",
    icon: Bot,
    links: [
      {
        label: "Article",
        href: "https://dev.to/shogun444/i-tested-openui-with-ollama-models-heres-what-actually-worked-45m7",
        external: true,
      },
      {
        label: "GitHub",
        href: "https://github.com/shogun444/openui-ollama-localsetup",
        external: true,
      },
      { label: "Ollama", href: "https://ollama.com", external: true },
    ],
  },
  {
    name: "Genui VS Code Extension",
    description:
      "Preview '.openui' files live in VS Code and Open VSX-compatible editors while agents write OpenUI Lang.",
    type: "Extension",
    status: "Community",
    accent: "blue",
    icon: Code2,
    links: [
      {
        label: "VS Code",
        href: "https://marketplace.visualstudio.com/items?itemName=Ginaphi.generative-ui",
        external: true,
      },
      {
        label: "Open VSX",
        href: "https://open-vsx.org/extension/ginaphi/generative-ui",
        external: true,
      },
    ],
  },
  {
    name: "OpenClaw OS Plugin",
    description: "Use OpenUI inside OpenClaw OS through the external OpenClaw plugin package.",
    type: "Plugin",
    status: "Official",
    accent: "orange",
    icon: Sparkles,
    links: [
      {
        label: "GitHub",
        href: "https://github.com/thesysdev/openclaw-os/tree/main/packages/claw-plugin",
        external: true,
      },
      { label: "Website", href: "/openclaw-os", external: true },
    ],
  },
  {
    name: "AppLess",
    description:
      "An experimental no-app phone experience that streams OpenUI-generated native interfaces on iOS and Android.",
    type: "App",
    status: "Official",
    accent: "green",
    icon: MonitorSmartphone,
    links: [{ label: "GitHub", href: "https://github.com/thesysdev/appless", external: true }],
  },
  {
    name: "OpenUI Plotly",
    description:
      "Scaffold a Next.js generative UI chat with typed Plotly chart components for data-heavy responses.",
    type: "Package",
    status: "Community",
    accent: "purple",
    icon: Package,
    links: [
      {
        label: "npm",
        href: "https://www.npmjs.com/package/@vishxrad/openui-plotly?activeTab=readme",
        external: true,
      },
    ],
  },
  {
    name: "Vue Lang",
    description: "Define OpenUI component libraries and render OpenUI Lang responses in Vue 3.",
    type: "Framework",
    status: "Official",
    accent: "green",
    icon: Code2,
    links: [
      {
        label: "GitHub",
        href: "https://github.com/thesysdev/openui/tree/main/packages/vue-lang",
        external: true,
      },
      { label: "npm", href: "https://www.npmjs.com/package/@openuidev/vue-lang", external: true },
    ],
  },
  {
    name: "Svelte Lang",
    description: "Define OpenUI component libraries and render OpenUI Lang responses in Svelte 5.",
    type: "Framework",
    status: "Official",
    accent: "orange",
    icon: Code2,
    links: [
      {
        label: "GitHub",
        href: "https://github.com/thesysdev/openui/tree/main/packages/svelte-lang",
        external: true,
      },
      {
        label: "npm",
        href: "https://www.npmjs.com/package/@openuidev/svelte-lang",
        external: true,
      },
    ],
  },
  {
    name: "React Native Example",
    description: "A mobile chat example showing OpenUI rendered in a React Native application.",
    type: "Example",
    status: "Official",
    accent: "slate",
    icon: MonitorSmartphone,
    links: [
      {
        label: "GitHub",
        href: "https://github.com/thesysdev/openui/tree/main/examples/app-frameworks/react-native",
        external: true,
      },
      {
        label: "Docs",
        href: "/docs/integrations",
      },
    ],
  },
  {
    name: "FastAPI Backend Example",
    description:
      "A full-stack example streaming OpenUI Lang from a Python FastAPI backend into a Vite + React frontend.",
    type: "Example",
    status: "Official",
    accent: "green",
    icon: Server,
    links: [
      {
        label: "GitHub",
        href: "https://github.com/thesysdev/openui/tree/main/examples/app-frameworks/fastapi",
        external: true,
      },
    ],
  },
  {
    name: "AI Native Dashboard",
    description:
      "An OpenUI-powered infinite canvas for generating movable, resizable dashboard widgets from natural language.",
    type: "App",
    status: "Community",
    accent: "green",
    icon: Sparkles,
    links: [
      { label: "GitHub", href: "https://github.com/jaibhasin/AI-Native-Dashboard", external: true },
    ],
  },
  {
    name: "Learnify",
    description:
      "Pause any NPTEL lecture and ask in your own language; OpenUI renders answers, quizzes, flashcards, and notes from the lecture.",
    type: "App",
    status: "Community",
    featured: true,
    accent: "blue",
    icon: BookOpenCheck,
    screenshot: "/community-projects/learnify.jpg",
    links: [
      { label: "GitHub", href: "https://github.com/ahmedfahim21/Learnify", external: true },
      { label: "Website", href: "https://learnify.ahmedfahim.dev/", external: true },
    ],
  },
  {
    name: "QwenPaw OpenUI",
    description:
      "A QwenPaw plugin that brings tables, charts, forms, and sliders into chat, themed to match QwenPaw, so you can adjust inputs and send your choices back.",
    type: "Plugin",
    status: "Community",
    accent: "orange",
    icon: PlugZap,
    screenshot: "/community-projects/qwenpaw.jpg",
    links: [
      {
        label: "GitHub",
        href: "https://github.com/agentscope-ai/QwenPaw/tree/main/plugins/bundle/qwenpaw-openui",
        external: true,
      },
      { label: "Website", href: "https://qwenpaw.agentscope.io/", external: true },
    ],
  },
  {
    name: "AIRI",
    description:
      "A self-hosted AI companion whose model writes a card in OpenUI Lang for each tool's results, rendered in AIRI's Vue stage UI with @openuidev/lang-core.",
    type: "App",
    status: "Community",
    accent: "purple",
    icon: Sparkles,
    screenshot: "/community-projects/airi.jpg",
    links: [
      { label: "GitHub", href: "https://github.com/moeru-ai/airi", external: true },
      { label: "Website", href: "https://airi.moeru.ai/docs/", external: true },
    ],
  },
  {
    name: "OpenAlgo",
    description:
      "An open-source trading platform whose agent answers in OpenUI Lang, rendered through a fixed component library next to its charts.",
    type: "App",
    status: "Community",
    accent: "green",
    icon: MonitorSmartphone,
    screenshot: "/community-projects/openalgo.jpg",
    links: [
      { label: "GitHub", href: "https://github.com/marketcalls/openalgo", external: true },
      { label: "Website", href: "https://docs.openalgo.in", external: true },
    ],
  },
  {
    name: "Windshift",
    description:
      "A self-hosted work management platform where you build custom dashboard widgets in OpenUI Lang, rendered with @openuidev/svelte-lang.",
    type: "App",
    status: "Community",
    accent: "blue",
    icon: MonitorSmartphone,
    screenshot: "/community-projects/windshift.jpg",
    links: [
      { label: "GitHub", href: "https://github.com/Windshiftapp/core", external: true },
      { label: "Website", href: "https://windshift.sh", external: true },
    ],
  },
  {
    name: "Peri",
    description:
      "A lightweight Rust coding agent whose SDK ships an OpenUI renderer, so the agent's answers render as OpenUI programs in its clients.",
    type: "App",
    status: "Community",
    accent: "orange",
    icon: Bot,
    screenshot: "/community-projects/peri.jpg",
    links: [
      { label: "GitHub", href: "https://github.com/KonghaYao/peri", external: true },
      { label: "Website", href: "https://docs.peri-code.dev/", external: true },
    ],
  },
  {
    name: "OriginTrail DKG",
    description:
      "The Decentralized Knowledge Graph node UI streams OpenUI Lang from the node to render entity detail panels from knowledge graph data.",
    type: "App",
    status: "Community",
    accent: "slate",
    icon: Server,
    screenshot: "/community-projects/origintrail-dkg.jpg",
    links: [
      { label: "GitHub", href: "https://github.com/OriginTrail/dkg", external: true },
      { label: "Website", href: "https://origintrail.io", external: true },
    ],
  },
  {
    name: "OpenUI Sports",
    description:
      "A registry of soccer, NBA, and NFL components where a model answers sports questions in OpenUI Lang and an iOS app renders it as native SwiftUI views while it streams.",
    type: "App",
    status: "Community",
    accent: "blue",
    icon: MonitorSmartphone,
    screenshot: "/community-projects/openui-sports.jpg",
    links: [
      { label: "GitHub", href: "https://github.com/mireabot/openui-gen", external: true },
      {
        label: "Website",
        href: "https://naivesolution.dev/projects/openui-sports",
        external: true,
      },
    ],
  },
  {
    name: "Bub",
    description:
      "A tiny, plugin-based agent runtime whose AG-UI plugin streams replies and runs browser tools in an OpenUI chat frontend.",
    type: "Framework",
    status: "Community",
    accent: "purple",
    icon: Bot,
    links: [
      { label: "GitHub", href: "https://github.com/bubbuild/bub", external: true },
      { label: "Docs", href: "https://bub.build/docs/integrations/ag-ui/", external: true },
    ],
  },
  {
    name: "Fleet Prime",
    description:
      "A local browser workspace for coding and research with Prime Agent, where the agent builds dashboards and inline UI with OpenUI Lang from the session's data.",
    type: "App",
    status: "Community",
    accent: "blue",
    icon: Code2,
    links: [
      { label: "GitHub", href: "https://github.com/Qredence/fleet-prime-agent", external: true },
      {
        label: "Docs",
        href: "https://docs.qredence.ai/fleet-prime-agent/introduction",
        external: true,
      },
    ],
  },
  {
    name: "bb Dashboards",
    description:
      "A bb plugin where the agent writes dashboards in OpenUI Lang with the dashboard library, saves each change as a version, and refreshes live data without a model call.",
    type: "Plugin",
    status: "Community",
    accent: "blue",
    icon: PlugZap,
    screenshot: "/community-projects/bb-dashboards.jpg",
    links: [
      {
        label: "GitHub",
        href: "https://github.com/ahsan7162/bb-plugin-dashboards",
        external: true,
      },
      {
        label: "Website",
        href: "https://muhammad-ahsan-dev.vercel.app/products/bb-dashboards",
        external: true,
      },
    ],
  },
  {
    name: "Commonly",
    description:
      "An open-source workspace where a team and its agents share pods, and agents post interactive cards in OpenUI Lang through Commonly's API, MCP server, and CLI.",
    type: "App",
    status: "Community",
    accent: "blue",
    icon: Bot,
    screenshot: "/community-projects/commonly.jpg",
    links: [
      { label: "GitHub", href: "https://github.com/Team-Commonly/commonly", external: true },
      { label: "Website", href: "https://commonly.me", external: true },
      {
        label: "Docs",
        href: "https://github.com/Team-Commonly/commonly/blob/main/docs/api/agent-ui-cards.md",
        external: true,
      },
    ],
  },
  {
    name: "OpenUI Live Replies",
    description:
      "A bb plugin that lets agents answer in OpenUI Lang, drawn inline in the chat reply, with buttons and forms that send the user's answer back into the thread.",
    type: "Plugin",
    status: "Community",
    accent: "green",
    icon: PlugZap,
    screenshot: "/community-projects/openui-live-replies.jpg",
    links: [
      { label: "GitHub", href: "https://github.com/ahsan7162/bb-plugin-openui", external: true },
      {
        label: "Website",
        href: "https://muhammad-ahsan-dev.vercel.app/products/openui-live-replies",
        external: true,
      },
    ],
  },
];

/** The project's own site, as opposed to its repo, docs page, or an article about it. */
export function getLiveLink(project: ProjectItem): ProjectLink | undefined {
  return project.links.find((link) => link.label === "Website");
}

/** Community projects on the Demos page, featured first: every one with a live site to
    open. Appearing elsewhere (the Integrations page, the homepage showcase) does not
    keep a project off this list. */
export function getCommunityProjects(): ProjectItem[] {
  return (
    labProjects
      .filter((project) => project.status === "Community" && Boolean(getLiveLink(project)))
      // The sort is stable, so the rest keep their order.
      .sort((a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured)))
  );
}
