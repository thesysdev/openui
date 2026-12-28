import { defineComponent, h, shallowRef, type PropType } from "vue";
import {
  loadedIcon,
  loadIcon,
  type IconDrawing,
  type LoadedIcon,
} from "../../common/react-components/icons";
import { usePageEffect } from "../../vue/effect";
import { isHydrating } from "../../vue/id";

/** A lucide drawing, with the markup lucide-react gives it. */
export function drawIcon(icon: LoadedIcon, size: number, className?: string, strokeWidth = 2) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width={strokeWidth}
      stroke-linecap="round"
      stroke-linejoin="round"
      class={[icon.className, className]}
      aria-hidden="true"
    >
      {icon.drawing.map(([tag, attributes]) => h(tag, attributes))}
    </svg>
  );
}

/** An icon that comes with the page rather than on first use. */
export const icon = (name: string, drawing: unknown): LoadedIcon => ({
  className: `lucide lucide-${name}`,
  drawing: drawing as IconDrawing,
});

/** An icon by name, loaded on first use. The one shown stays until the next has loaded. */
export const LucideIcon = defineComponent({
  name: "LucideIcon",
  props: {
    name: { type: String, required: true },
    size: { type: Number, required: true },
    iconClass: String as PropType<string>,
  },
  setup(props) {
    // The server sent no icon, so while its HTML is taken over there is none yet.
    const shown = shallowRef(isHydrating() ? undefined : loadedIcon(props.name));
    usePageEffect(
      () => [props.name] as const,
      ([name]) => {
        // While a program streams in, the name can change before the last one has loaded.
        let current = true;
        void loadIcon(name).then((found) => {
          if (current && found) shown.value = found;
        });
        return () => {
          current = false;
        };
      },
    );
    return () => (shown.value ? drawIcon(shown.value, props.size, props.iconClass) : null);
  },
});
