import { clsx } from "clsx";
import type { VNodeChild } from "vue";
import { names, pressableStyles } from "../../common/components/Pressable/pressable.styles";
import { checkIcon, onColor, onColorClass } from "../../common/shared/color";
import { bg, radius, space, type Color, type Radius } from "../../common/shared/props";
import { style } from "../../vue/style";

export interface PressableProps {
  /** Called with the tile's element, e.g. to read its text. */
  onPress: (element: HTMLElement) => void;
  /** Shows a light wash, a ring and a check badge; undefined leaves aria-pressed off. */
  selected?: boolean;
  /** Ignores presses, e.g. while the answer is still streaming. */
  disabled?: boolean;
  /** Padding in 4px steps. */
  padding?: number;
  background?: Color;
  radius?: Radius;
  mode: "light" | "dark";
}

/** Makes any content clickable, such as a tile or a swatch. */
export function pressable(
  { onPress, selected, disabled, padding, background, mode, ...props }: PressableProps,
  children: VNodeChild,
) {
  const press = (tile: EventTarget | null) => {
    if (!disabled) onPress(tile as HTMLElement);
  };
  return (
    <div
      role="button"
      tabindex={0}
      aria-pressed={selected === undefined ? undefined : !!selected}
      aria-disabled={disabled || undefined}
      class={clsx(pressableStyles.root, names.root, onColorClass(background))}
      style={style({
        padding: space(padding),
        ["--_openui-intelligent-pressable-padding" as string]: space(padding),
        background: bg(background),
        // The page's tick; onColor sets the colored tile's own, which wins.
        ["--_openui-intelligent-pressable-check-default" as string]: checkIcon(mode),
        ...onColor(background),
        borderRadius: radius(props.radius),
      })}
      onClick={({ target, currentTarget }) => {
        // Clicks meant for a control inside the tile stay with that control.
        const control = (target as Element).closest(
          "button,a,input,select,textarea,label,[role=button]",
        );
        if (control === currentTarget) press(currentTarget);
      }}
      onKeydown={(event) => {
        const { target, currentTarget, key } = event;
        if (target !== currentTarget || (key !== "Enter" && key !== " ")) return;
        event.preventDefault();
        press(currentTarget);
      }}
    >
      {children}
    </div>
  );
}
