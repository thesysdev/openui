import { clsx } from "clsx";
import type { VNodeChild } from "vue";
import { cardStyles, names } from "../../common/components/Card/card.styles";
import { names as flowNames, flowStyles } from "../../common/shared/flow.styles";
import { space } from "../../common/shared/props";
import { style } from "../../vue/style";

export interface CardProps {
  /** outline (the default) is a bordered panel; soft is a filled panel for summaries. */
  variant?: "outline" | "soft";
  /** Padding in 4px steps. */
  padding?: number;
  /** Space between children in 4px steps. Without one, blocks are spaced like an article. */
  gap?: number;
}

/** Panel with a border; soft is a filled panel for summaries. */
export function card({ padding, gap, ...props }: CardProps, children: VNodeChild) {
  const variant = props.variant === "soft" ? "soft" : "outline";
  return (
    <section
      class={clsx(
        cardStyles.root,
        names.root,
        cardStyles.variant[variant],
        names.variant[variant],
        gap == null && [flowStyles.root, flowNames.root],
      )}
      style={style({ padding: space(padding), gap: space(gap) })}
    >
      {children}
    </section>
  );
}
