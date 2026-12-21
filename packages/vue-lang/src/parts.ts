// Building blocks for the Renderer slots (react-lang components/index.tsx).
import { h, type FunctionalComponent, type PropType, type StyleValue } from "vue";

// ─── Loading style injection (once per document) ───

let loadingStyleInjected = false;
function ensureLoadingStyle() {
  if (loadingStyleInjected || typeof document === "undefined") return;
  loadingStyleInjected = true;
  const style = document.createElement("style");
  style.textContent = `@keyframes openui-spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }`;
  document.head.appendChild(style);
}

/** Default query loader: a small spinner pinned to the top-right corner. */
export const Spinner: FunctionalComponent = () => {
  ensureLoadingStyle();
  return h("div", {
    role: "status",
    "aria-label": "Loading data",
    style: {
      position: "absolute",
      top: "8px",
      right: "8px",
      width: "16px",
      height: "16px",
      border: "2px solid #e5e7eb",
      borderTopColor: "#3b82f6",
      borderRadius: "50%",
      animation: "openui-spin 0.6s linear infinite",
      zIndex: 10,
    },
  });
};

/** A div that fades its content while queries load; omit `dimmed` to leave opacity untouched. */
export const View: FunctionalComponent<{ dimmed?: boolean }> = (props, { attrs, slots }) => {
  const style = attrs["style"] as StyleValue;
  return h(
    "div",
    {
      ...attrs,
      style:
        props.dimmed === undefined
          ? style
          : [{ opacity: props.dimmed ? 0.7 : 1, transition: "opacity 0.2s ease" }, style],
    },
    slots["default"]?.(),
  );
};
View.props = { dimmed: { type: Boolean, default: undefined } };
View.inheritAttrs = false;

/** A button that runs `onActivate` unless disabled or the click handler calls preventDefault(). */
export const Button: FunctionalComponent<{ onActivate: () => void; disabled?: boolean }> = (
  props,
  { attrs, slots },
) => {
  // Vue merges listeners into an array when several are given
  const onClick = [attrs["onClick"]].flat().filter(Boolean) as ((event: MouseEvent) => void)[];
  return h(
    "button",
    {
      type: "button",
      ...attrs,
      disabled: props.disabled,
      onClick: (event: MouseEvent) => {
        if (props.disabled || event.defaultPrevented) return;
        for (const listener of onClick) listener(event);
        if (!event.defaultPrevented) props.onActivate();
      },
    },
    slots["default"]?.(),
  );
};
Button.props = {
  onActivate: { type: Function as PropType<() => void>, required: true },
  disabled: { type: Boolean, default: undefined },
};
Button.inheritAttrs = false;
