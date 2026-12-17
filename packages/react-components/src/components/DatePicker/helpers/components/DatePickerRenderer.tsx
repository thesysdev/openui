"use client";

import clsx from "clsx";
import { forwardRef, useEffect, useRef } from "react";
import type { DayButtonProps, RootProps } from "react-day-picker";
import { Calendar } from "../../../Calendar";
import { CalendarDefaultsContext } from "../../../Calendar/CalendarDefaultsContext";
import { datePickerCalendarStyles, datePickerStyles, names } from "../../datePicker.styles";
import { useDatePicker } from "../context/DatePickerContext";

const CalendarRoot = ({ rootRef, className, ...props }: RootProps) => {
  const styles = datePickerCalendarStyles;
  return (
    <div
      {...props}
      ref={rootRef}
      className={clsx(className, styles.content, names.calendarContent)}
    />
  );
};

/** react-day-picker's day button, focused without scrolling: the calendar opens before it is placed. */
const DayButton = ({ day: _day, modifiers, ...props }: DayButtonProps) => {
  const ref = useRef<HTMLButtonElement>(null);
  const focused = modifiers["focused"];
  useEffect(() => {
    if (focused) ref.current?.focus({ preventScroll: true });
  }, [focused]);
  return <button ref={ref} {...props} />;
};

const DatepickerRenderer = forwardRef<
  HTMLDivElement,
  { className?: string; style?: React.CSSProperties }
>(({ className, style }, ref) => {
  const styles = datePickerStyles;
  const { selectedDate, selectedRange, mode, setSelectedDate, setSelectedRange } = useDatePicker();
  return (
    <div ref={ref} className={clsx(styles.calendar, names.calendar, className)} style={style}>
      <CalendarDefaultsContext.Provider value={true}>
        {mode === "single" ? (
          <Calendar
            components={{ Root: CalendarRoot, DayButton }}
            mode="single"
            selected={selectedDate}
            defaultMonth={selectedDate}
            onSelect={setSelectedDate}
            autoFocus
            startMonth={new Date(1900, 0)}
            endMonth={new Date(2100, 11)}
          />
        ) : (
          <Calendar
            components={{ Root: CalendarRoot, DayButton }}
            mode="range"
            selected={selectedRange}
            defaultMonth={selectedRange?.from}
            onSelect={setSelectedRange}
            autoFocus
            startMonth={new Date(1900, 0)}
            endMonth={new Date(2100, 11)}
          />
        )}
      </CalendarDefaultsContext.Provider>
    </div>
  );
});
export { DatepickerRenderer };
