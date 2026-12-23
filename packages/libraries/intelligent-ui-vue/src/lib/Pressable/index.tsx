import { useIsStreaming } from "@openuidev/vue-lang";
import { definitions } from "../../common/lib/definitions";
import { textOf } from "../../common/shared/text";
import { pressable } from "../../components/Pressable/Pressable";
import { useThemeMode } from "../../components/ThemeProvider/ThemeProvider";
import { bind } from "../bind";
import { useRunAction } from "../controls";

export const Pressable = bind(definitions.Pressable, (p) => {
  const run = useRunAction();
  const streaming = useIsStreaming();
  const mode = useThemeMode();
  return () => {
    const { children, action, selected, padding, background, radius } = p.props;
    return pressable(
      {
        onPress: (tile) => void run(textOf(tile), action, false),
        selected,
        disabled: streaming.value || !action,
        padding,
        background,
        radius,
        mode: mode(),
      },
      p.renderNode(children),
    );
  };
});
