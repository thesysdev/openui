import type { CSSProperties } from "react";
import { Reveal } from "../../cloud/Reveal";
import pair from "../../cloud/ValiditySection.module.css";
import { palette } from "./Composer";
import { OneLineDemo } from "./OneLineDemo";
import styles from "./ProblemPair.module.css";

/* The problem and the answer, as the cloud page's pair of cards
   (cloud/ValiditySection). Left: today's assistant, a pile of questions
   landing one on top of the other. Right: the same request typed as one
   line, its pickers opening above the bar, sent, and done. Both pictures
   share one canvas size, so the cards line up. */

const QUESTIONS: { text: string; x: number; y: number; r: number }[] = [
  { text: "Where would you like to stay?", x: 0, y: 20, r: -4 },
  { text: "Which dates work for you?", x: 194, y: 53, r: 3 },
  { text: "How many guests?", x: 56, y: 87, r: 2 },
  { text: "Are any of them kids?", x: 232, y: 120, r: -3 },
  { text: "What’s your budget per night?", x: 0, y: 151, r: -2 },
  { text: "Any must-haves?", x: 272, y: 184, r: 4 },
  { text: "Which of these three cabins?", x: 24, y: 218, r: 3 },
  { text: "Should I book it for $824?", x: 192, y: 251, r: -2 },
];

export function ProblemPair() {
  return (
    <Reveal className={`${pair.pair} ${styles.pair}`}>
      <article className={pair.card} aria-labelledby="one-shot-chat-title">
        <h2 id="one-shot-chat-title" className={`${pair.title} ${styles.title}`}>
          Stuck in another long chat with your assistant?
        </h2>
        <p className={styles.lead}>Turn-based agents take forever to register a request.</p>
        <div className={`${styles.picture} ${styles.lines}`}>
          <ul className={`${styles.canvas} ${styles.pile} ${palette}`} aria-label="Questions">
            {QUESTIONS.map((q, i) => (
              <li
                key={q.text}
                className={styles.bubble}
                style={
                  {
                    "--x": `${q.x}px`,
                    "--y": `${q.y}px`,
                    "--r": `${q.r}deg`,
                    "--i": i,
                  } as CSSProperties
                }
              >
                <span className={styles.q}>Q{i + 1}</span>
                {q.text}
              </li>
            ))}
          </ul>
        </div>
      </article>

      <article className={pair.card} aria-labelledby="one-shot-line-title">
        <h2 id="one-shot-line-title" className={`${pair.title} ${styles.title}`}>
          One-shot assistants get it done in one go.
        </h2>
        <p className={styles.lead}>They enrich your query in real time, as you type.</p>
        <div className={`${styles.picture} ${styles.lines} ${styles.linesGood}`}>
          <OneLineDemo />
        </div>
      </article>
    </Reveal>
  );
}
