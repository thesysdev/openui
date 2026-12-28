import { definitions } from "../../common/lib/definitions";
import { Carousel as CarouselView } from "../../components/Carousel/Carousel";
import { bind } from "../bind";

export const Carousel = bind(definitions.Carousel, (p) => () => {
  const { children, itemWidth, gap } = p.props;
  const items = (Array.isArray(children) ? children.flat() : []).filter((c) => c != null);
  return (
    <CarouselView count={items.length} itemWidth={itemWidth} gap={gap}>
      {{ item: (i: number) => p.renderNode(items[i]) }}
    </CarouselView>
  );
});
