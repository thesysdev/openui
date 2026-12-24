import { clsx, type ClassValue } from "clsx";
import { Check, ChevronDown } from "lucide";
import {
  SelectContent,
  SelectItem,
  SelectItemIndicator,
  SelectItemText,
  SelectPortal,
  SelectRoot,
  SelectTrigger,
  SelectViewport,
} from "reka-ui";
import { defineComponent, onDeactivated, shallowRef, watch, type PropType } from "vue";
import type { CSSProperties } from "../../common/css";
import { baseSelect } from "../../common/react-components";
import { overlayRoot, useEscape } from "../../vue/escape";
import { optionalBoolean, text } from "../../vue/props";
import { style } from "../../vue/style";
import { drawIcon, icon } from "../Icon/LucideIcon";
import { useIntelligentTheme } from "../ThemeProvider/ThemeProvider";

const { selectStyles: base, names } = baseSelect;
const CHECK = icon("check", Check);
const CHEVRON = icon("chevron-down", ChevronDown);

/** Stands in for an option whose value is "", which reka-ui does not allow on an item. */
const EMPTY = "\u0000empty";

export interface SelectOption {
  value: string;
  label: string;
}

/** A dropdown: the library's Select, and the month and year menus of its calendar. */
export const Select = defineComponent({
  name: "Select",
  inheritAttrs: false,
  props: {
    options: { type: Array as PropType<SelectOption[]>, required: true },
    /** The chosen option's value, or "" for none. */
    value: { type: String, required: true },
    size: { type: String as PropType<"md" | "lg">, default: "md" },
    placeholder: text(),
    /** Marks the chosen option in the menu. */
    tick: { type: Boolean, default: true },
    /** The menu's distance from the field, and how far it is moved along it. */
    offset: { type: Number, default: 2 },
    align: { type: Number, default: 0 },
    menuClass: null as unknown as PropType<ClassValue>,
    menuStyle: Function as PropType<() => CSSProperties>,
    viewportClass: null as unknown as PropType<ClassValue>,
    itemClass: null as unknown as PropType<ClassValue>,
    /** Where the menu is drawn. Left out: the panel around the field, or the page. */
    container: Object as PropType<HTMLElement>,
    ariaRequired: optionalBoolean,
    ariaInvalid: optionalBoolean,
  },
  emits: { change: (_: string) => true },
  setup(props, { emit, attrs }) {
    const theme = useIntelligentTheme();
    const open = shallowRef(false);
    const trigger = shallowRef<HTMLButtonElement>();
    useEscape(
      () => open.value,
      () => {
        open.value = false;
      },
      true,
    );

    // A page that <KeepAlive> puts away stays mounted, and the menu is not inside it.
    onDeactivated(() => {
      open.value = false;
    });

    // The focus goes back to the field once the press that closed the menu is over, as in React.
    // reka-ui does it during the press, which then takes the focus away again.
    const refocus = (event: Event) => {
      event.preventDefault();
      setTimeout(() => trigger.value?.focus({ preventScroll: true }));
    };

    // A click that no press came before is one on the field's label, or made by a script or a screen
    // reader. It opens the menu, as in React, unless the field was used with a mouse.
    let pointer = "";
    let pressed = false;
    const press = (event: PointerEvent) => {
      pointer = event.pointerType;
      pressed = true;
    };
    const click = () => {
      if (!pressed && pointer !== "mouse") open.value = true;
      pressed = false;
    };

    // The option that has the focus can leave an open menu. The menu then takes it, so that the
    // arrow keys go on.
    watch(
      () => props.options,
      () => {
        if (!open.value || document.activeElement !== document.body) return;
        const menu = trigger.value?.getAttribute("aria-controls");
        if (menu) document.getElementById(menu)?.focus({ preventScroll: true });
      },
      { flush: "post" },
    );

    // While the menu is closed reka-ui keeps its options in an empty box, which must not take up
    // space in a panel or on the page.
    let aside: HTMLElement | undefined;
    const drawMenu = () => {
      const { size, menuStyle } = props;
      const root = props.container ?? (trigger.value ? overlayRoot(trigger.value) : undefined);
      if (trigger.value) aside ??= document.createElement("div");
      return (
        <SelectPortal to={(open.value ? root : aside) as HTMLElement | undefined}>
          {() => (
            <SelectContent
              position="popper"
              sideOffset={props.offset}
              alignOffset={props.align}
              // Inside a panel that scrolls, it must not be cut off.
              positionStrategy={root && root !== document.body ? "fixed" : "absolute"}
              onCloseAutoFocus={refocus}
              class={clsx(
                base.content,
                names.content,
                base.contentSize[size],
                names.contentSize[size],
                base.position.popper,
                names.position.popper,
                props.menuClass,
                theme?.portalClass,
              )}
              style={style({
                // The shared styles read the name React's library uses.
                ["--radix-select-trigger-width" as string]: "var(--reka-select-trigger-width)",
                ...menuStyle?.(),
              })}
            >
              {() => (
                <SelectViewport
                  class={clsx(base.viewport, names.viewport, props.viewportClass)}
                  data-position="popper"
                >
                  {() => props.options.map(drawItem)}
                </SelectViewport>
              )}
            </SelectContent>
          )}
        </SelectPortal>
      );
    };
    const drawItem = ({ value, label }: SelectOption, i: number) => (
      <SelectItem
        key={`${value}-${i}`}
        value={value === "" ? EMPTY : value}
        class={clsx(
          base.item,
          names.item,
          props.tick && [base.showTick, names.showTick.true],
          props.itemClass,
        )}
      >
        {() => [
          props.tick ? (
            <span class={clsx(base.checkWrapper, names.checkWrapper)}>
              <SelectItemIndicator class={names.indicator}>
                {() => drawIcon(CHECK, 24, clsx(base.checkIcon, names.checkIcon))}
              </SelectItemIndicator>
            </span>
          ) : null,
          <SelectItemText class={names.itemText}>{() => label}</SelectItemText>,
        ]}
      </SelectItem>
    );

    return () => {
      const { options, value, size, placeholder, ariaRequired, ariaInvalid } = props;
      const chosen = options.find((o) => o.value === value);
      const { class: className, ...rest } = attrs;
      const shown = chosen && value === "" ? EMPTY : value;
      return (
        <SelectRoot
          open={open.value}
          onUpdate:open={(next) => {
            open.value = next;
          }}
          modelValue={shown}
          onUpdate:modelValue={(next) => {
            // Choosing what is chosen already is no change.
            if (next !== shown) emit("change", next === EMPTY ? "" : String(next));
          }}
        >
          {() => [
            <SelectTrigger asChild>
              {() => (
                <button
                  ref={trigger}
                  {...rest}
                  class={clsx(
                    base.trigger,
                    names.trigger,
                    base.size[size],
                    names.size[size],
                    className as ClassValue,
                  )}
                  aria-required={ariaRequired || undefined}
                  aria-invalid={ariaInvalid || undefined}
                  onPointerdown={press}
                  onClick={click}
                >
                  <span class={names.value}>
                    <span style={{ "pointer-events": "none" }}>
                      {chosen ? <span class={names.itemText}>{chosen.label}</span> : placeholder}
                    </span>
                  </span>
                  {drawIcon(CHEVRON, 24, clsx(base.triggerIcon, names.triggerIcon))}
                </button>
              )}
            </SelectTrigger>,
            drawMenu(),
          ]}
        </SelectRoot>
      );
    };
  },
});
