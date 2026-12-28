import {
  CalendarDate,
  getDayOfWeek,
  getLocalTimeZone,
  isSameDay,
  today,
  type DateValue,
} from "@internationalized/date";
import { clsx } from "clsx";
import {
  CalendarCell,
  CalendarCellTrigger,
  CalendarGrid,
  CalendarGridBody,
  CalendarGridHead,
  CalendarGridRow,
  CalendarHeadCell,
  CalendarRoot,
} from "reka-ui";
import { defineComponent, shallowRef, type PropType } from "vue";
import { baseCalendar, baseDatePicker } from "../../common/react-components";
import { style } from "../../vue/style";
import { Select, type SelectOption } from "../Select/Select";
import { MONTHS } from "./dates";

const { calendarStyles: base, calendarDropdownStyles: menus, names } = baseCalendar;
const { datePickerCalendarStyles, names: pickerNames } = baseDatePicker;

const FIRST = new CalendarDate(1900, 1, 1);
const LAST = new CalendarDate(2100, 12, 31);
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const monthOptions: SelectOption[] = MONTHS.map((label, i) => ({ value: String(i + 1), label }));
const yearOptions: SelectOption[] = Array.from({ length: LAST.year - FIRST.year + 1 }, (_, i) => {
  const year = String(FIRST.year + i);
  return { value: year, label: year };
});

/** One month, with menus for the month and the year, 1900 to 2100. */
export const Calendar = defineComponent({
  name: "Calendar",
  props: {
    /** The chosen day. */
    value: Object as PropType<CalendarDate>,
    /** Names it, together with its month. */
    label: { type: String, required: true },
  },
  emits: { pick: (_: DateValue) => true },
  setup(props, { emit, expose }) {
    const now = today(getLocalTimeZone());
    const start = props.value ?? now;
    /** The day that arrow keys start from. Its month is the one shown. */
    const at = shallowRef<DateValue>(
      start.compare(FIRST) < 0 ? FIRST : start.compare(LAST) > 0 ? LAST : start,
    );
    const root = shallowRef<HTMLElement>();
    const months = shallowRef<HTMLElement>();

    expose({
      /** Moves focus to the chosen day, or today. The calendar opens before it is placed, so the page must not scroll to it. */
      focus: () =>
        root.value?.querySelector<HTMLElement>("[data-focused]")?.focus({ preventScroll: true }),
    });

    // The menus cover the days below them, whatever size the theme gives those.
    const size = () => months.value?.getBoundingClientRect() ?? { width: 0, height: 0 };
    const caption = () => (
      <div class={clsx(base.monthCaption, names.monthCaption)}>
        <div class={clsx(base.dropdowns, names.dropdowns)}>
          <Select
            options={monthOptions}
            value={String(at.value.month)}
            onChange={(month) => {
              at.value = at.value.set({ month: Number(month) });
            }}
            class={clsx(
              menus.selectTrigger,
              names.selectTrigger,
              base.monthsDropdown,
              names.monthsDropdown,
            )}
            aria-label="Choose the Month"
            container={root.value}
            offset={4}
            menuClass={clsx(menus.selectContentMonths, names.selectContentMonths)}
            menuStyle={() => ({ maxHeight: size().height - 45, minWidth: size().width })}
          />
          <Select
            options={yearOptions}
            value={String(at.value.year)}
            onChange={(year) => {
              at.value = at.value.set({ year: Number(year) });
            }}
            class={clsx(
              menus.selectTrigger,
              names.selectTrigger,
              base.yearsDropdown,
              names.yearsDropdown,
            )}
            aria-label="Choose the Year"
            container={root.value}
            offset={4}
            align={-75}
            tick={false}
            menuClass={clsx(menus.selectContentYears, names.selectContentYears)}
            menuStyle={() => ({ maxHeight: size().height - 45, minHeight: size().height - 45 })}
            viewportClass={clsx(menus.selectViewport, names.selectViewport)}
            itemClass={clsx(menus.selectItem, names.selectItem)}
          />
          <span role="status" aria-live="polite" style={HIDDEN}>
            {title()}
          </span>
        </div>
      </div>
    );
    const title = () => `${MONTHS[at.value.month - 1]} ${at.value.year}`;

    const day = (date: DateValue, month: DateValue) => {
      const outside = date.month !== month.month;
      const chosen = !!props.value && isSameDay(date, props.value);
      const isToday = isSameDay(date, now);
      return (
        <CalendarCell
          key={date.toString()}
          date={date}
          class={clsx(base.day, names.day)}
          data-today-unselected={(!outside && isToday && !chosen) || undefined}
          data-selection={!outside && chosen ? "single" : undefined}
        >
          {() =>
            // Only the month's own days are drawn.
            outside ? null : (
              <CalendarCellTrigger asChild day={date} month={month}>
                {() => (
                  <button
                    type="button"
                    class={clsx(base.dayButton, names.dayButton)}
                    // Safari does not focus a button that is clicked, and arrow keys go on from it.
                    onClick={(event) => {
                      at.value = date;
                      (event.currentTarget as HTMLElement).focus({ preventScroll: true });
                    }}
                    aria-label={`${isToday ? "Today, " : ""}${WEEKDAYS[weekday(date)]}, ${
                      MONTHS[date.month - 1]
                    } ${date.day}, ${date.year}${chosen ? ", selected" : ""}`}
                  >
                    {date.day}
                  </button>
                )}
              </CalendarCellTrigger>
            )
          }
        </CalendarCell>
      );
    };

    return () => (
      <div ref={root} class={clsx(names.root, base.layout.fullscreen, names.layout.fullscreen)}>
        <CalendarRoot
          class={clsx(
            base.content,
            names.content,
            datePickerCalendarStyles.content,
            pickerNames.calendarContent,
          )}
          {...{ role: "group" }}
          locale="en-US"
          calendarLabel={props.label}
          // Never undefined: reka-ui would then keep a day of its own, one the field refused too.
          modelValue={props.value ?? (null as unknown as undefined)}
          onUpdate:modelValue={(date) => date && emit("pick", date as DateValue)}
          placeholder={at.value as CalendarDate}
          onUpdate:placeholder={(date) => {
            at.value = date;
          }}
          preventDeselect
          minValue={FIRST}
          maxValue={LAST}
        >
          {({ grid }: { grid: { value: DateValue; rows: DateValue[][] }[] }) => (
            <div ref={months} class={names.months}>
              {grid.map((month) => (
                <div key={month.value.toString()} class={clsx(base.month, names.month)}>
                  {caption()}
                  <CalendarGrid
                    {...{ role: "grid" }}
                    aria-label={title()}
                    class={clsx(base.monthGrid, names.monthGrid)}
                  >
                    {() => [
                      <CalendarGridHead>
                        {() => (
                          <CalendarGridRow class={clsx(base.weekdays, names.weekdays)}>
                            {() =>
                              WEEKDAYS.map((name) => (
                                <CalendarHeadCell
                                  key={name}
                                  class={clsx(base.weekday, names.weekday)}
                                  {...{ scope: "col" }}
                                  aria-label={name}
                                >
                                  {() => name.slice(0, 2)}
                                </CalendarHeadCell>
                              ))
                            }
                          </CalendarGridRow>
                        )}
                      </CalendarGridHead>,
                      <CalendarGridBody class={names.weeks}>
                        {() =>
                          month.rows.map((week) => (
                            <CalendarGridRow key={week[0].toString()} class={names.week}>
                              {() => week.map((date) => day(date, month.value))}
                            </CalendarGridRow>
                          ))
                        }
                      </CalendarGridBody>,
                    ]}
                  </CalendarGrid>
                </div>
              ))}
            </div>
          )}
        </CalendarRoot>
      </div>
    );
  },
});

const HIDDEN = style({
  border: 0,
  clip: "rect(0 0 0 0)",
  height: 1,
  margin: -1,
  overflow: "hidden",
  padding: 0,
  position: "absolute",
  width: 1,
  whiteSpace: "nowrap",
});

/** 0 for Sunday, whatever the page's language is. */
const weekday = (date: DateValue) => getDayOfWeek(date, "en-US");
