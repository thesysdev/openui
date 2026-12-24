import { useIsStreaming } from "@openuidev/vue-lang";
import { definitions } from "../../common/lib/definitions";
import { Celebration as CelebrationView } from "../../components/Celebration/Celebration";
import { bind } from "../bind";

export const Celebration = bind(definitions.Celebration, (p) => {
  const streaming = useIsStreaming();
  return () => <CelebrationView when={p.props.when === true} paused={streaming.value} />;
});
