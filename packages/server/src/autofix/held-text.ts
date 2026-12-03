import { showableLength } from "./diagnostics";
import { MAX_AUTOFIX_GENERATION_LENGTH } from "./types";

/**
 * One streamed text. Shown as it arrives, except its UI block's closer and what follows, which
 * are held so a repair can go inside the block before them.
 */
export class HeldText {
  /** The text so far, or null once too long to send to Autofix. */
  text: string | null = "";
  private shown = 0;

  /** Adds a delta and returns what can be shown now. */
  push(delta: string): string {
    if (this.text === null) return delta;
    const text = this.text + delta;
    // Too large to send to Autofix; stop holding.
    if (text.length > MAX_AUTOFIX_GENERATION_LENGTH) {
      this.text = null;
      return text.slice(this.shown);
    }
    this.text = text;
    const end = Math.max(this.shown, showableLength(text));
    const shown = text.slice(this.shown, end);
    this.shown = end;
    return shown;
  }

  get holding(): boolean {
    return this.text !== null && this.shown < this.text.length;
  }

  /** Returns the held text, now shown. */
  release(): string {
    if (this.text === null) return "";
    const held = this.text.slice(this.shown);
    this.shown = this.text.length;
    return held;
  }
}
