import { clsx, type ClassValue } from "clsx";
import { ChevronDown } from "lucide";
import { PopoverAnchor, PopoverContent, PopoverPortal, PopoverRoot } from "reka-ui";
import { defineComponent, shallowRef, type PropType } from "vue";
import { baseDatePicker } from "../../common/react-components";
import { overlayRoot, useEscape } from "../../vue/escape";
import { text } from "../../vue/props";
import { drawIcon, icon } from "../Icon/LucideIcon";
import { useIntelligentTheme } from "../ThemeProvider/ThemeProvider";
import { Calendar } from "./Calendar";
import { readDate, spokenDate, writeDate } from "./dates";

const { datePickerStyles: base, names } = baseDatePicker;
const CHEVRON = icon("chevron-down", ChevronDown);

/** A date field with a calendar that opens under it. */
export const DatePicker = defineComponent({
  name: "DatePicker",
  props: {
    /** The chosen date as "YYYY-MM-DD". Anything else shows no date. */
    value: text(),
    /** Names the field and its calendar. */
    label: text(),
    rootClass: null as unknown as PropType<ClassValue>,
  },
  emits: { pick: (_: string) => true },
  setup(props, { emit }) {
    const theme = useIntelligentTheme();
    const open = shallowRef(false);
    const root = shallowRef<HTMLElement>();
    const trigger = shallowRef<HTMLElement>();
    const calendar = shallowRef<{ focus: () => void }>();

    useEscape(
      () => open.value,
      () => {
        open.value = false;
        trigger.value?.focus();
      },
    );
    const inField = (event: CustomEvent<{ originalEvent: Event }>) =>
      !!root.value?.contains(event.detail.originalEvent.target as Node);

    const drawPanel = () => {
      const container = root.value ? overlayRoot(root.value) : undefined;
      return (
        <PopoverPortal to={container as HTMLElement | undefined}>
          {() => (
            <PopoverContent
              class={clsx(base.content, names.content, theme?.portalClass)}
              aria-label={props.label || "Choose a date"}
              aria-labelledby={undefined}
              side="bottom"
              align="start"
              sideOffset={5}
              collisionPadding={8}
              // Inside a panel that scrolls, it must not be cut off.
              positionStrategy={container && container !== document.body ? "fixed" : "absolute"}
              onOpenAutoFocus={(event) => {
                event.preventDefault();
                calendar.value?.focus();
              }}
              // The field opens and closes it itself.
              onInteractOutside={(event) => {
                if (inField(event as CustomEvent<{ originalEvent: Event }>)) event.preventDefault();
              }}
            >
              {() => (
                <div class={clsx(base.menu, names.menu)}>
                  <div class={clsx(base.calendar, names.calendar)}>
                    <Calendar
                      ref={calendar}
                      value={readDate(props.value)}
                      onPick={(date) => emit("pick", writeDate(date))}
                    />
                  </div>
                </div>
              )}
            </PopoverContent>
          )}
        </PopoverPortal>
      );
    };

    return () => {
      const { value, label, rootClass } = props;
      const shown = readDate(value) ? spokenDate(value ?? "") : "Select a date";
      return (
        <PopoverRoot
          open={open.value}
          onUpdate:open={(next) => {
            open.value = next;
          }}
        >
          {() => [
            <PopoverAnchor asChild>
              {() => (
                <div ref={root} class={clsx(base.root, names.root, names.mode.single, rootClass)}>
                  <div
                    ref={trigger}
                    class={clsx(base.trigger, names.trigger)}
                    data-state={open.value ? "open" : "closed"}
                    data-placeholder={readDate(value) ? undefined : true}
                    role="button"
                    tabindex={0}
                    // A label around a div names nothing.
                    aria-label={label ? `${label}, ${shown}` : undefined}
                    aria-haspopup="dialog"
                    aria-expanded={open.value}
                    onClick={(event) => {
                      event.stopPropagation();
                      open.value = !open.value;
                    }}
                    onKeydown={(event) => {
                      if (event.key !== "Enter" && event.key !== " ") return;
                      event.preventDefault();
                      open.value = !open.value;
                    }}
                  >
                    <span class={clsx(base.text, names.text)}>{shown}</span>
                    {drawIcon(CHEVRON, 16, clsx(base.icon, names.icon))}
                  </div>
                </div>
              )}
            </PopoverAnchor>,
            drawPanel(),
          ]}
        </PopoverRoot>
      );
    };
  },
});
