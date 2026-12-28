import { useIsStreaming } from "@openuidev/vue-lang";
import { definitions } from "../../common/lib/definitions";
import { HtmlView as HtmlViewComponent } from "../../components/HtmlView/HtmlView";
import { bind } from "../bind";

export const HtmlView = bind(definitions.HtmlView, (p) => {
  const streaming = useIsStreaming();
  return () => {
    const { html, height, title, data } = p.props;
    return (
      <HtmlViewComponent
        html={typeof html === "string" ? html : ""}
        height={height}
        title={title}
        pending={streaming.value}
        data={data}
      />
    );
  };
});
