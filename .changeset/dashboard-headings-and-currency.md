---
"@openuidev/dashboard-library": patch
---

Dashboards get section headings that say what they show, and money in the right currency.

- The prompt examples used the headings "Trends" and "Detail", which the title rule bans, and models copied them. The examples now name each section by its content, and the rule lists the generic headings models still wrote.
- The prompt now asks for the currency code in every money format, US dollars by default: `{type: "currency-compact", currency: "USD"}`. A plain `"currency"` format still prints dollars, whatever the data is in, and models used it for other currencies.
- Money whose currency code is read from data that has none prints without a symbol. Before, it printed dollars, or failed to render for `""` and other text that isn't a code. A format with no `currency` at all still prints US dollars.
- In the written-in data example, the channel breakdown follows the period filter, so its total matches the headline.
