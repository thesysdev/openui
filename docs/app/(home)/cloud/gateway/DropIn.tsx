"use client";

import { LogoBubbles } from "../../components/LogoBubbles/LogoBubbles";
import { stackChipStyles, type StackChipItem } from "../../components/StackChip/StackChip";
import { STACK_ROWS } from "../../sections/CompatibilitySection/CompatibilitySection";
import compat from "../../sections/CompatibilitySection/CompatibilitySection.module.css";
import styles from "./landing.module.css";

/* What keeps working when the base URL changes, as three cards on one
   question: your SDK, your API, your cache and gateway. Each leads with the
   picture that proves its line: the clients' logos, the two APIs trading
   places, and a request passing through your gateway on its way to ours.
   Models stay with the next section, which owns them. */

const pick = (label: string, names: string[]) =>
  STACK_ROWS.find((r) => r.label === label)?.items.filter((i) => names.includes(i.name)) ?? [];

const SDKS = [
  ...pick("LLMs", ["OpenAI"]),
  ...pick("Backend", ["Vercel AI SDK", "LangChain", "LangGraph", "CrewAI", "Haystack", "n8n"]),
];

/* The two APIs as two stacked cards that trade places every 3s. */
function ApiStack() {
  const apis = [
    { name: "Chat Completions", path: "POST /v1/chat/completions" },
    { name: "Responses", path: "POST /v1/responses" },
  ];
  return (
    <div className={styles.apiStack} aria-hidden="true">
      {apis.map((a) => (
        <span key={a.name} className={styles.apiCard}>
          <b>{a.name}</b>
          <code>{a.path}</code>
        </span>
      ))}
    </div>
  );
}

const white = `${stackChipStyles.badgeWhite} ${stackChipStyles.badgeWithBorder}`;
const logo = (
  name: string,
  slug: string,
  iconColor: string,
  badgeClassName = white,
): StackChipItem => ({ name, iconKind: "image", slug, iconColor, badgeClassName });

const GATEWAYS: StackChipItem[] = [
  {
    name: "Portkey",
    iconKind: "image",
    localSrc: "/brand-icons/portkey.svg",
    iconColor: "000000",
    badgeClassName: white,
  },
  logo("Cloudflare AI Gateway", "cloudflare", "ffffff", stackChipStyles.badgeCloudflare),
  logo("Kong AI Gateway", "kong", "003459"),
  logo("Envoy AI Gateway", "envoyproxy", "ac6199"),
  logo("Traefik", "traefikproxy", "24a1c1"),
  { name: "LiteLLM", iconKind: "text", iconText: "🚅", badgeClassName: white },
  {
    name: "OpenRouter",
    iconKind: "image",
    localSrc: "/brand-icons/openrouter-glyph.svg",
    iconColor: "000000",
    badgeClassName: white,
  },
];

const CARDS = [
  {
    title: "Your SDK",
    description: "Any OpenAI-compatible client works. Change its base URL and nothing else.",
    art: (
      <div className={styles.sdkArt}>
        <LogoBubbles items={SDKS} />
      </div>
    ),
    names: SDKS.map((i) => i.name).join(", "),
  },
  {
    title: "Both APIs",
    description: "Chat Completions and Responses, both streaming.",
    art: <ApiStack />,
  },
  {
    title: "Your cache and gateway",
    description: "Keep your cache and your existing gateway in front.",
    art: (
      <div className={styles.sdkArt}>
        <LogoBubbles items={GATEWAYS} stagger={2} />
      </div>
    ),
    names: GATEWAYS.map((i) => i.name).join(", "),
  },
];

export function DropIn() {
  return (
    <ul className={`${compat.cards} ${styles.keepThree}`}>
      {CARDS.map((card) => (
        <li key={card.title} className={compat.card}>
          <div className={styles.keepArt}>{card.art}</div>
          <h3 className={compat.cardTitle}>{card.title}</h3>
          <p className={compat.cardDescription}>{card.description}</p>
          {card.names ? <p className="sr-only">{card.names}</p> : null}
        </li>
      ))}
    </ul>
  );
}
