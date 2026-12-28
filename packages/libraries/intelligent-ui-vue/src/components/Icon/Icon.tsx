import { clsx } from "clsx";
import { defineComponent } from "vue";
import { iconStyles, names } from "../../common/components/Icon/icon.styles";
import { fgText } from "../../common/shared/props";
import { text } from "../../vue/props";
import { style } from "../../vue/style";
import { glyph } from "./Glyph";

// A Map, because a program can ask an object for "constructor".
const ICON_SIZE = new Map(Object.entries({ sm: 14, md: 18, lg: 24, xl: 32 }));

/** A lucide icon by name, e.g. "map-pin". */
export const Icon = defineComponent({
  name: "Icon",
  props: { name: text(), size: text<"sm" | "md" | "lg" | "xl">(), color: text() },
  setup(props) {
    return () => {
      const px = ICON_SIZE.get(props.size ?? "md") ?? 18;
      // The span holds the icon's room while it loads.
      return (
        <span
          class={clsx(iconStyles.root, names.root)}
          style={style({ color: fgText(props.color), width: px, height: px })}
        >
          {glyph(props.name, px)}
        </span>
      );
    };
  },
});
