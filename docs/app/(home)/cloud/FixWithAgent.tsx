import { Bot, ChevronDown, Copy } from "lucide-react";
import styles from "./FixWithAgent.module.css";

/* The "Fix with your agent" banner's picture: the top of the Debug fix
   detail, with "Fix with agent" pressed and its popover open below it.
   The popover picks the agent, shows the prompt it gets (the fix, the file
   and line, how to check it), and hands it over with one action: copy.
   Drawn still, the whole popover inside the window. */

/* `wide` marks a logo whose artwork sits inside a padded square, so it
   draws a size up to match the others. */
const AGENTS = [
  { name: "Claude Code", logo: "/brand-icons/anthropic.svg" },
  { name: "Cursor", logo: "/brand-icons/cursor.svg" },
  { name: "Codex", logo: "/brand-icons/openai.svg", wide: true },
];

export function FixWithAgent() {
  return (
    <div className={styles.stage}>
      {/* The fix detail's head, in low-fidelity blocks so the eye goes to
          the button and its popover: a bar for the title, a chip and a
          shorter bar for the meta. */}
      <div className={styles.head}>
        <div className={styles.heading}>
          <span className={styles.titleBlock} />
          <span className={styles.metaBlocks}>
            <i data-tone="error" />
            <i />
          </span>
        </div>
        <span className={styles.button} data-pressed="true">
          <Bot />
          Fix with agent
          <ChevronDown />
        </span>
      </div>

      {/* The popover, hung from the pressed button. */}
      <div className={styles.popover}>
        <div className={styles.agents}>
          {AGENTS.map((agent, i) => (
            <span key={agent.name} data-active={i === 0}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={agent.logo} alt="" data-wide={agent.wide ? "true" : undefined} />
              {agent.name}
            </span>
          ))}
        </div>

        <div className={styles.prompt}>
          <p>
            In <code>prompts/hotel-search.md</code>, line 19 uses <code>PhotoGallery</code>, which
            v2.4 removed. Replace it with <code>Carousel(images)</code>.
          </p>
          <p>Then confirm the last 50 failing outputs no longer reference it.</p>
        </div>

        <div className={styles.foot}>
          <span className={styles.hint}>Paste it into Claude Code</span>
          <span className={styles.secondary}>
            <Copy />
            Copy prompt
          </span>
        </div>
      </div>
    </div>
  );
}
