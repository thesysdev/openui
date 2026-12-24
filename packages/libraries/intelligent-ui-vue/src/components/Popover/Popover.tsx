import { clsx } from "clsx";
import {
  defineComponent,
  nextTick,
  onBeforeUnmount,
  onDeactivated,
  onMounted,
  onUpdated,
  shallowRef,
  Teleport,
} from "vue";
import { names, popoverStyles } from "../../common/components/Popover/popover.styles";
import { useUniqueId } from "../../vue/id";
import { style } from "../../vue/style";
import { useIntelligentTheme } from "../ThemeProvider/ThemeProvider";

/** Space kept between the panel and the screen edge, and between the panel and its trigger. */
const EDGE = 12;
const GAP = 8;

/** The tab stops in `root`. A radio group or segmented control is one stop, its chosen option. */
const tabStops = (root: HTMLElement) =>
  [
    ...root.querySelectorAll<HTMLElement>(
      "a[href], button, input, select, textarea, [tabindex]:not([tabindex='-1'])",
    ),
  ].filter(
    (el) =>
      el.tabIndex >= 0 &&
      !el.matches(":disabled") &&
      !(
        el instanceof HTMLInputElement &&
        el.type === "radio" &&
        !el.checked &&
        root.querySelector(`input[name="${CSS.escape(el.name)}"]:checked`)
      ),
  );

/**
 * Opens a small, non-modal panel. Positioned from the panel's measured size (before paint, so it
 * never jumps): below the trigger, or above when there is no room below and there is room above,
 * and kept inside the screen. Focus moves into the panel on open. Escape, or tabbing past the
 * panel's first or last control, closes it and returns focus to the trigger, so the page's tab
 * order continues from there; clicking elsewhere closes it too. An icon-only trigger is named
 * "Show details", which also names the panel.
 */
export const Popover = defineComponent({
  name: "Popover",
  emits: {
    /** A key pressed in the panel, which is not inside the components around the trigger. */
    keydown: (_: KeyboardEvent) => true,
  },
  setup(_, { slots, emit }) {
    const open = shallowRef(false);
    const at = shallowRef<{ left: number; top: number; maxHeight: number }>();
    const button = shallowRef<HTMLButtonElement>();
    const panel = shallowRef<HTMLDivElement>();
    const id = useUniqueId();
    const triggerId = `${id}-trigger`;
    const panelId = `${id}-panel`;
    // The panel is drawn outside its ThemeProvider, so it carries that provider's theme with it.
    const theme = useIntelligentTheme();

    // An icon-only trigger has no text to name it, or the panel it labels. The text may still be
    // streaming in.
    const unnamed = shallowRef(false);
    const name = () => {
      unnamed.value = !button.value?.textContent?.trim();
    };
    onMounted(name);
    onUpdated(name);

    const inPanel = (node: EventTarget | null) =>
      node instanceof Node && !!panel.value?.contains(node);

    const onPointer = ({ target }: PointerEvent) => {
      if (!inPanel(target) && !button.value?.contains(target as Node)) close(false);
    };
    const onKey = (event: KeyboardEvent) => {
      // Nested calendars and menus handle Escape first.
      if (event.key === "Escape" && !event.defaultPrevented) close(true);
    };
    const onScroll = ({ target }: Event) => {
      // Capturing sees every scroll on the page, including a table or carousel inside the panel.
      if (!inPanel(target)) close(inPanel(document.activeElement));
    };
    const unlisten = () => {
      document.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
    };
    onBeforeUnmount(unlisten);

    function close(refocus: boolean) {
      unlisten();
      open.value = false;
      at.value = undefined;
      if (refocus) button.value?.focus({ preventScroll: true });
    }

    // A page that <KeepAlive> puts away stays mounted, and the panel is not inside it.
    onDeactivated(() => close(false));

    async function show() {
      open.value = true;
      // Drawn hidden, measured, then placed.
      await nextTick();
      if (!open.value || !button.value || !panel.value) return;
      const r = button.value.getBoundingClientRect();
      const { width, height } = panel.value.getBoundingClientRect();
      const below = window.innerHeight - EDGE - r.bottom - GAP;
      const above = r.top - GAP - EDGE;
      // When it fits on neither side, it goes where there is more room and scrolls.
      const up = height > below && (height <= above || above > below);
      const maxHeight = Math.max(up ? above : below, 0);
      const top = up ? r.top - GAP - Math.min(height, maxHeight) : r.bottom + GAP;
      const left = Math.min(Math.max(EDGE, r.left), window.innerWidth - width - EDGE);
      at.value = { left: Math.max(EDGE, left), top, maxHeight };
      document.addEventListener("pointerdown", onPointer);
      window.addEventListener("keydown", onKey);
      window.addEventListener("scroll", onScroll, true);
      await nextTick();
      if (open.value) panel.value?.focus({ preventScroll: true });
    }

    const onTab = (event: KeyboardEvent) => {
      const root = panel.value;
      if (event.key !== "Tab" || !root) return;
      const stops = tabStops(root);
      const focused = document.activeElement;
      const first = stops[0] ?? root;
      const last = stops.at(-1) ?? root;
      const leaving = event.shiftKey
        ? focused === first || focused === root
        : focused === last || (stops.length === 0 && focused === root);
      if (!leaving) return;
      event.preventDefault();
      close(true);
    };
    const onFocusout = ({ relatedTarget }: FocusEvent) => {
      if (relatedTarget && !inPanel(relatedTarget) && relatedTarget !== button.value) close(false);
    };

    return () => [
      <button
        ref={button}
        id={triggerId}
        type="button"
        class={clsx(
          popoverStyles.trigger,
          names.trigger,
          unnamed.value && popoverStyles.iconTrigger,
        )}
        aria-haspopup="dialog"
        aria-expanded={open.value}
        aria-controls={open.value ? panelId : undefined}
        aria-label={unnamed.value ? "Show details" : undefined}
        onClick={() => (open.value ? close(false) : void show())}
      >
        {slots.trigger?.()}
      </button>,
      open.value ? (
        <Teleport to="body">
          <div
            ref={panel}
            id={panelId}
            role="dialog"
            data-openui-overlay-root=""
            aria-labelledby={triggerId}
            tabindex={-1}
            class={clsx(popoverStyles.panel, names.panel, theme?.portalClass)}
            style={style(at.value ? { ...at.value } : { left: 0, top: 0, visibility: "hidden" })}
            data-theme={button.value?.closest("[data-theme]")?.getAttribute("data-theme")}
            onKeydown={(event) => {
              onTab(event);
              emit("keydown", event);
            }}
            onFocusout={onFocusout}
          >
            {slots.default?.()}
          </div>
        </Teleport>
      ) : null,
    ];
  },
});
