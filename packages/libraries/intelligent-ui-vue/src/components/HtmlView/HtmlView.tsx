import { clsx } from "clsx";
import { defineComponent, shallowRef, watch, type PropType } from "vue";
import { documentFor } from "../../common/components/HtmlView/document";
import { htmlViewStyles, names } from "../../common/components/HtmlView/htmlView.styles";
import { usePageEffect } from "../../vue/effect";
import { style } from "../../vue/style";
import { useThemeMode } from "../ThemeProvider/ThemeProvider";

// The view's own 1px border, top and bottom, around the page.
const BORDER = 2;
const MIN_HEIGHT = 80;
const MAX_HEIGHT = 2400;
const AUTO_START = 360;
const clamp = (height: number) => Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, height));

/** A sandboxed HTML page with inline JS, for games and canvas. */
export const HtmlView = defineComponent({
  name: "HtmlView",
  props: {
    /** A whole page: markup, inline styles and inline scripts. */
    html: { type: String, required: true },
    /** In px; without one, the view fits its content. */
    height: null as unknown as PropType<number>,
    title: null as unknown as PropType<string>,
    /** Only these explicit numeric inputs are forwarded to the embedded page. */
    data: null as unknown as PropType<Record<string, number>>,
    /**
     * Shows a placeholder instead, e.g. while the page is still streaming: it would load again with
     * every chunk.
     */
    pending: { type: Boolean, required: true },
  },
  setup(props) {
    const frame = shallowRef<HTMLIFrameElement>();
    const mode = useThemeMode();
    const measured = shallowRef<number>();
    const fixed = () =>
      typeof props.height === "number" && props.height > 0 ? clamp(props.height) : undefined;

    // A theme change is sent to the running page, so it keeps its state.
    const srcdoc = shallowRef("");
    watch(
      () => props.html,
      (html) => (srcdoc.value = documentFor(html, mode())),
      { immediate: true },
    );

    // The page's origin is opaque, so there is none to name. It is told nothing but these.
    const send = (message: unknown) => frame.value?.contentWindow?.postMessage(message, "*");
    const sendScheme = () => send({ type: "openui-intelligent-html-view-scheme", scheme: mode() });
    const sendData = () => {
      const { data } = props;
      if (!data || typeof data !== "object" || Array.isArray(data)) return;
      // Only explicit finite numbers.
      const inputs = Object.entries(data).filter(([, value]) => Number.isFinite(value));
      if (inputs.length) send(Object.fromEntries(inputs));
    };
    usePageEffect(() => [mode()] as const, sendScheme);
    usePageEffect(() => [props.data] as const, sendData);

    usePageEffect(
      () => [fixed()] as const,
      ([height]) => {
        if (height) return;
        const onMessage = ({ source, data }: MessageEvent) => {
          if (!source || source !== frame.value?.contentWindow) return;
          const message = data as { type?: unknown; height?: unknown } | null;
          if (
            message?.type === "openui-intelligent-html-view-height" &&
            typeof message.height === "number" &&
            Number.isFinite(message.height)
          )
            measured.value = clamp(message.height + BORDER);
        };
        window.addEventListener("message", onMessage);
        send("openui-intelligent-html-view-measure");
        return () => window.removeEventListener("message", onMessage);
      },
    );

    return () => (
      <div
        class={clsx(htmlViewStyles.root, names.root)}
        style={style({ height: fixed() ?? measured.value ?? AUTO_START })}
      >
        {props.pending ? (
          <div class={clsx(htmlViewStyles.wait, names.wait)}>Preparing the interactive view…</div>
        ) : (
          // The page comes last, so it never loads without the sandbox.
          <iframe
            // Chrome can keep the first page when srcdoc changes right after insertion.
            key={srcdoc.value}
            ref={frame}
            class={clsx(htmlViewStyles.frame, names.frame)}
            title={props.title || "Interactive view"}
            sandbox="allow-scripts"
            referrerpolicy="no-referrer"
            loading="lazy"
            onLoad={() => {
              sendScheme();
              sendData();
            }}
            srcdoc={srcdoc.value}
          />
        )}
      </div>
    );
  },
});
