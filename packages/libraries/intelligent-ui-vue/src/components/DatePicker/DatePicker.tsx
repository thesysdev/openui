import { clsx, type ClassValue } from "clsx";
import { ChevronDown } from "lucide";
import { PopoverAnchor, PopoverContent, PopoverPortal, PopoverRoot } from "reka-ui";
import { defineComponent, onDeactivated, shallowRef, type PropType } from "vue";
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
    /**
     * Whether the calendar is open. The field keeps it, since a label or an error that comes or goes
     * makes this a new one.
     */
    open: { type: Boolean, required: true },
  },
  emits: { pick: (_: string) => true, toggle: (_: boolean) => true },
  setup(props, { emit }) {
    const theme = useIntelligentTheme();
    const root = shallowRef<HTMLElement>();
    const trigger = shallowRef<HTMLElement>();
    const calendar = shallowRef<{ focus: () => void }>();

    useEscape(
      () => props.open,
      () => {
        emit("toggle", false);
        trigger.value?.focus();
      },
    );
    // A page that <KeepAlive> puts away stays mounted, and the calendar is not inside it.
    onDeactivated(() => emit("toggle", false));

    const inField = (event: CustomEvent<{ originalEvent: Event }>) =>
      !!root.value?.contains(event.detail.originalEvent.target as Node);

    const name = () => props.label || "Choose a date";
    const drawPanel = () => {
      const container = root.value ? overlayRoot(root.value) : undefined;
      return (
        <PopoverPortal to={container as HTMLElement | undefined}>
          {() => (
            <PopoverContent
              class={clsx(base.content, names.content, theme?.portalClass)}
              aria-label={name()}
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
                      label={name()}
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
      const { value, label, rootClass, open } = props;
      const shown = readDate(value) ? spokenDate(value ?? "", 4) : "Select a date";
      return (
        <PopoverRoot open={open} onUpdate:open={(next) => emit("toggle", next)}>
          {() => [
            <PopoverAnchor asChild>
              {() => (
                <div ref={root} class={clsx(base.root, names.root, names.mode.single, rootClass)}>
                  <div
                    ref={trigger}
                    class={clsx(base.trigger, names.trigger)}
                    data-state={open ? "open" : "closed"}
                    data-placeholder={readDate(value) ? undefined : true}
                    role="button"
                    tabindex={0}
                    // A label around a div names nothing.
                    aria-label={label ? `${label}, ${shown}` : undefined}
                    aria-haspopup="dialog"
                    aria-expanded={open}
                    onClick={(event) => {
                      event.stopPropagation();
                      emit("toggle", !props.open);
                    }}
                    onKeydown={(event) => {
                      if (event.key !== "Enter" && event.key !== " ") return;
                      event.preventDefault();
                      emit("toggle", !props.open);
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
