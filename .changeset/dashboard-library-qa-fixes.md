---
"@openuidev/dashboard-library": minor
---

Fixes from dashboard QA:

- `@DateRange($range)` turns a date filter's value (a preset such as "30d", or a custom "from..to" range) into start and end dates, plus the period before, so queries get real dates. The live example and rules use it instead of working out days in SQL.
- `SearchFilter` is back. A Table's `search` takes its `$variable`; text written there is ignored.
- SelectFilter and MultiSelectFilter options can hold a loaded list beside fixed options (`[{value: "all", …}, loaded]`), read as one list.
- A Table date column of timestamps shows the time of day.
- A CompareToggle hides when nothing on the dashboard has previous values to compare.
- On phones, a card whose content sizes itself (Table, KeyValues, Donut) no longer keeps the row's height.
- Prompt notes on change in points for rates, "All" options, multi-select values and filter options from failed tools.
