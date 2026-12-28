import { useIsStreaming } from "@openuidev/vue-lang";
import { definitions } from "../../common/lib/definitions";
import { Button as ButtonView } from "../../components/Button/Button";
import { bind } from "../bind";
import { useFormSubmit, useRunAction } from "../controls";

export const Button = bind(definitions.Button, (p) => {
  const runAction = useRunAction();
  const streaming = useIsStreaming();
  const label = () => String(p.props.label ?? "");
  const run = () => void runAction(label(), p.props.action, true);
  useFormSubmit(
    () => p.props.action,
    () => !p.props.disabled && !streaming.value,
    // A solid Button (the default) is the main one, unless it is a red one.
    () => (p.props.variant ?? "solid") === "solid" && p.props.color !== "danger",
    run,
  );
  return () => (
    <ButtonView
      variant={p.props.variant}
      size={p.props.size}
      color={p.props.color}
      icon={p.props.icon}
      block={p.props.block}
      disabled={!!p.props.disabled || streaming.value}
      onClick={run}
    >
      {label}
    </ButtonView>
  );
});
