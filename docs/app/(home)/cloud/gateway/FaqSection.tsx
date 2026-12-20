import {
  FaqSection as MarketingFaqSection,
  type MarketingFaq,
} from "../../sections/FaqSection/FaqSection";

/* The questions a team asks before moving its model calls: whether it
   needs Gateway at all, what it turns on, whether it fits the stack, then
   money and data. Every answer follows the Gateway docs. */
const FAQS: MarketingFaq[] = [
  {
    question: "Do I need OpenUI Gateway to use OpenUI?",
    answer: [
      "No. OpenUI works without Gateway. You can call any supported LLM directly and use generatePrompt to create the system prompt.",
      "Gateway is the simplest way to use OpenUI Cloud: one base URL turns on Autofix, Reliability, and Review, with model routing and provider failover.",
    ],
  },
  {
    question: "What does Gateway turn on?",
    answer: [
      "Autofix repairs generated UI as it streams, on by default. Reliability tracks every error with nothing to install. Review captures every session, so your team can read it, annotate it, and trace each answer step by step.",
    ],
  },
  {
    question: "Which APIs does Gateway support?",
    answer: [
      "Chat Completions and the Responses API, both OpenAI-compatible and both with streaming. Point any OpenAI SDK at https://api.thesys.dev/v1.",
    ],
  },
  {
    question: "Will it work with my cache and my existing gateway?",
    answer: [
      "Yes. Gateway honors your upstream cache configuration, and runs behind Portkey or any other OpenAI-compatible gateway.",
    ],
  },
  {
    question: "Can I use my existing OpenAI, Anthropic, or Google credits?",
    answer: [
      "Yes. Add your provider key on the BYOK page of the OpenUI Console, and Gateway uses it for that provider's models. Models from other providers use Gateway credits. BYOK is available on every plan, including Free.",
    ],
  },
  {
    question: "Does Gateway mark up model prices?",
    answer: [
      "No. Tokens cost the provider's list price, with or without your own key. Each response also uses one API call from your plan.",
    ],
  },
  {
    question: "Are corrections billed separately?",
    answer: [
      "No. Corrections use a dedicated model tuned for low latency, and every correction call is included in your plan.",
    ],
  },
  {
    question: "What happens to my data?",
    answer: [
      "Requests to paid models use zero data retention. Free models are the exception: their request data may be used for training.",
    ],
  },
];

export function FaqSection() {
  return (
    <MarketingFaqSection
      faqs={FAQS}
      titleId="gateway-faq"
      firstOpen
      contact={
        <>
          Have another question? Join our{" "}
          <a href="https://discord.com/invite/Pbv5PsqUSv" target="_blank" rel="noopener noreferrer">
            Discord
          </a>
          .
        </>
      }
    />
  );
}
