import Link from "next/link";
import type { ReactNode } from "react";
import { FaqSection as MarketingFaqSection } from "../../sections/FaqSection/FaqSection";
import styles from "../../sections/FaqSection/FaqSection.module.css";

const FAQS: { question: string; answer: ReactNode[] }[] = [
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
    question: "How do I turn on OpenUI Review?",
    answer: [
      "Get your sessions into OpenUI: turn on capture in OpenUI Gateway, or send them through the ingestion API. Review works on every session that comes in, with nothing else to turn on.",
      "The same sessions also power Reliability Monitoring and the other OpenUI Cloud features.",
    ],
  },
  {
    question: "What does Gateway capture?",
    answer: [
      "The full trace of every session that runs through OpenUI Gateway: each step, its latency, the tokens in and out, every tool call, and the generated response.",
      "Once capture is on, Gateway captures every request. To leave one out, send a header with it that turns capture off for that request.",
    ],
  },
  {
    question: "What does OpenUI Review cost?",
    answer: [
      <>
        Nothing. You pay only for ingestion. See{" "}
        <Link className={styles.noteLink} href="/pricing">
          pricing
        </Link>
        .
      </>,
    ],
  },
];

export function FaqSection() {
  return (
    <MarketingFaqSection
      faqs={FAQS}
      titleId="review-faq"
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
