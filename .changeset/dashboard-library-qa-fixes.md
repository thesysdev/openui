---
"@openuidev/dashboard-library": minor
---

Fixes from dashboard QA:

- `@DateRange($range)` turns a date filter's value (a preset such as "30d", or a custom "from..to" range) into start and end dates, plus the period before, so queries get real dates. It reads "<n>d", "<n>w", "<n>m", "<n>y", "today", "yesterday", "mtd", "qtd", "ytd" and "all"; a DateRangeFilter leaves out any option it can't read, and shows "Pick dates" for a starting value it can't read. Month and year presets count whole months from a month's last day ("1m" on March 31 starts March 1), and a custom range with a day that isn't on the calendar is not a range. The live example and rules use it instead of working out days in SQL.
- `SearchFilter` is back. A Table's `search` takes its `$variable`; text written there is ignored.
- SelectFilter and MultiSelectFilter options can hold a loaded list beside fixed options (`[{value: "all", …}, loaded]`), read as one list.
- A Table date column of timestamps shows the time of day.
- A CompareToggle hides when nothing on the dashboard has previous values to compare. One bound to a `$variable` always shows, since the program reads its choice and has no previous values while it is off.
- On phones, a card whose content sizes itself (Table, KeyValues, Donut) no longer keeps the row's height.
- Prompt notes on change in points for rates, "All" options, multi-select values and filter options from failed tools.
- Compact KPI labels wrap to two lines instead of cutting off.
- Y axes measure their ticks, stack totals and reference values, so long numbers aren't cut on the left.
- Bars leave room for value labels on negative bars, so they don't cover the category names.
- A reference-line chip that would sit on top of bars is left out; the legend still lists the line.
- Screen-reader tables can't widen a phone dashboard.
- Donut treats a percent format as shares only when the parts add up to 100; other values print as numbers.
- On narrow cards a Dumbbell puts each name above its track, so the track keeps its width.
- Filter dropdowns open above the trigger when there's no room below, and scroll inside the space they get.
