---
"@openuidev/react-components": patch
"@openuidev/intelligent-ui-library": patch
---

A date can be picked inside a Popover.

- `react-components`: the DatePicker opens on the chosen date, opens and closes from the keyboard, keeps a scrolled page in place, lets Escape close only an open month or year menu, and stays open and unclipped inside a Popover. It can start empty.
- `intelligent-ui-library`: a DatePicker inside a Popover takes focus, sets the date and handles Escape before the Popover does. `DatePicker(null, …)` renders an empty picker.
