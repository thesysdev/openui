import { clsx } from "clsx";
import { Image as ImageDrawing } from "lucide";
import { computed, defineComponent, onMounted, shallowRef, type PropType } from "vue";
import { names, photoStyles } from "../../common/components/Photo/photo.styles";
import { radius, type Radius } from "../../common/shared/props";
import { mediaUrl } from "../../common/shared/url";
import { isHydrating } from "../../vue/id";
import { style } from "../../vue/style";
import { drawIcon, icon } from "../Icon/LucideIcon";

const imageIcon = icon("image", ImageDrawing);

/** A photo from `src`, or an empty photo placeholder when there is no `src` or it fails. */
export const Photo = defineComponent({
  name: "Photo",
  props: {
    /** What the photo shows, for screen readers. */
    alt: null as unknown as PropType<string>,
    /** An http(s) URL or data: URI. */
    src: null as unknown as PropType<string | null>,
    /** Width over height, 0.2 to 5 (default 1.5). */
    aspectRatio: null as unknown as PropType<number | null>,
    /** A radius token or px (default "lg"). */
    radius: null as unknown as PropType<Radius | null>,
    /** cover (the default) crops to the box; contain shows the whole photo. */
    fit: null as unknown as PropType<"cover" | "contain" | null>,
  },
  setup(props) {
    const failed = shallowRef<string>();
    const loaded = shallowRef<string>();
    const current = computed(() => {
      const src = mediaUrl(props.src);
      return src && src !== failed.value ? src : null;
    });
    // A photo in the server's HTML can load, or fail, before anything listens. Setting its address
    // again makes the browser say so again.
    const image = shallowRef<HTMLImageElement>();
    if (isHydrating())
      onMounted(() => {
        if (image.value?.complete && current.value) image.value.src = current.value;
      });
    return () => {
      const src = current.value;
      const alt = typeof props.alt === "string" ? props.alt.trim() : "";
      const { aspectRatio, fit } = props;
      const ratio =
        typeof aspectRatio === "number" && aspectRatio >= 0.2 && aspectRatio <= 5
          ? aspectRatio
          : 1.5;
      return (
        <div
          class={clsx(
            photoStyles.root,
            names.root,
            fit === "contain" && [photoStyles.contain, names.contain],
          )}
          data-state={!src ? "empty" : loaded.value === src ? "loaded" : undefined}
          style={style({ aspectRatio: ratio, borderRadius: radius(props.radius ?? "lg") })}
          role={src ? undefined : "img"}
          aria-label={src ? undefined : alt}
        >
          {src ? (
            // The address comes last: the browser may start to load as soon as it is set. The photo
            // before this one can still answer, and is not listened to any more.
            <img
              key={src}
              ref={image}
              class={clsx(photoStyles.image, names.image)}
              alt={alt}
              loading="lazy"
              referrerpolicy="no-referrer"
              onLoad={() => {
                if (current.value === src) loaded.value = src;
              }}
              onError={() => {
                if (current.value === src) failed.value = src;
              }}
              src={src}
            />
          ) : (
            drawIcon(imageIcon, 24, clsx(photoStyles.empty, names.empty), 1.5)
          )}
        </div>
      );
    };
  },
});
