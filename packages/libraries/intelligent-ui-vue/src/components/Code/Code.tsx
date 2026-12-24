import { clsx } from "clsx";
import { defineComponent, onBeforeUnmount, shallowRef } from "vue";
import { codeStyles, names } from "../../common/components/Code/code.styles";
import { Button } from "../Button/Button";

const STATES = {
  idle: { icon: "copy", text: "Copy", label: "Copy code" },
  copied: { icon: "check", text: "Copied", label: "Copied" },
  failed: { icon: "x", text: "Couldn't copy", label: "Couldn't copy code" },
} as const;

/** A code block with a header: the language and a copy button. */
export const Code = defineComponent({
  name: "Code",
  props: {
    code: { type: String, required: true },
    /** Shown in the header. */
    language: String,
  },
  setup(props) {
    const state = shallowRef<keyof typeof STATES>("idle");
    let timer: ReturnType<typeof setTimeout> | undefined;
    let mounted = true;
    onBeforeUnmount(() => {
      mounted = false;
      clearTimeout(timer);
    });
    const show = (next: keyof typeof STATES) => {
      // The browser may answer after the block has gone.
      if (!mounted) return;
      state.value = next;
      clearTimeout(timer);
      timer = setTimeout(() => (state.value = "idle"), 1500);
    };
    const copy = async () => {
      try {
        await navigator.clipboard.writeText(props.code);
        show("copied");
      } catch {
        // Blocked by the browser, or no clipboard at all on a page that isn't https.
        show("failed");
      }
    };
    return () => {
      const { icon, text, label } = STATES[state.value];
      return (
        <div class={clsx(codeStyles.root, names.root)}>
          <div class={clsx(codeStyles.head, names.head)}>
            <span>{props.language || "code"}</span>
            <Button
              variant="ghost"
              size="sm"
              icon={icon}
              aria-label={label}
              onClick={() => void copy()}
              class={clsx(codeStyles.copy, names.copy)}
            >
              {() => text}
            </Button>
          </div>
          <pre class={clsx(codeStyles.pre, names.pre)}>
            <code>{props.code}</code>
          </pre>
        </div>
      );
    };
  },
});
