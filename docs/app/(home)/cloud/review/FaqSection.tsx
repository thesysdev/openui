import {
  FaqSection as MarketingFaqSection,
  type MarketingFaq,
} from "../../sections/FaqSection/FaqSection";
import styles from "../../sections/FaqSection/FaqSection.module.css";

const FAQS: MarketingFaq[] = [
  {
    question: "How is OpenUI Review different from tracing tools?",
    answer: [
      "Tracing tools show how your agent ran. OpenUI Review starts from what users experienced: every session, the answers they got, and the notes your team leaves on them, with the trace behind each answer one click away.",
      "They work together. Export flagged responses as eval cases to tools such as Braintrust or LangSmith.",
    ],
  },
  {
    question: "Can my team comment on sessions?",
    answer: [
      "Yes. Add an annotation to any response in a session and @mention a teammate. Every annotation is listed on the Annotations page, with a link back to its session.",
    ],
  },
  {
    question: "What does OpenUI Review capture?",
    answer: [
      "The full trace of every session that runs through OpenUI Gateway: each step, its latency, the tokens in and out, every tool call, and the generated response.",
      "Once OpenUI Sessions is on, Gateway captures every request. To leave one out, send a header with it that turns OpenUI Sessions off for that request. Finer controls over what is captured are coming with ingestion and the Observability SDK.",
    ],
  },
  {
    question: "What does OpenUI Review cost?",
    answer: ["The first 10,000 events are free. After that, it’s $10 per 100,000 events."],
  },
  {
    question: "Do I need OpenUI Gateway?",
    answer: [
      "Yes, for now. OpenUI Review works through Gateway: route your app’s inference through Gateway, then turn on OpenUI Sessions in the OpenUI Console. It is off until you do.",
      "A way to use Review without Gateway, through ingestion and the Observability SDK, is coming soon.",
    ],
  },
];

export function FaqSection() {
  return (
    <MarketingFaqSection
      faqs={FAQS}
      titleId="observability-faq"
      firstOpen
      contact={
        <>
          Have another question?
          <br />
          Join our{" "}
          <a
            className={styles.noteLink}
            href="https://discord.com/invite/Pbv5PsqUSv"
            target="_blank"
            rel="noopener noreferrer"
          >
            Discord
          </a>
          .
        </>
      }
    />
  );
}
