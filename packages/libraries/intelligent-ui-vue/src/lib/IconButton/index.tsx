import { useIsStreaming } from "@openuidev/vue-lang";
import { definitions } from "../../common/lib/definitions";
import { iconButton } from "../../components/IconButton/IconButton";
import { bind } from "../bind";
import { useRunAction } from "../controls";

export const IconButton = bind(definitions.IconButton, (p) => {
  const run = useRunAction();
  const streaming = useIsStreaming();
  return () => {
    const { icon, variant, action } = p.props;
    const label = p.props.label || String(icon ?? "");
    return iconButton(
      { icon, variant },
      {
        "aria-label": label,
        title: p.props.label || undefined,
        disabled: streaming.value || !action,
        onClick: () => void run(label, action, false),
      },
    );
  };
});
