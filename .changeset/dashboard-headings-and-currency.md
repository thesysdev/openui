---
"@openuidev/dashboard-library": patch
---

Dashboards get section headings that say what they show, and money in the right currency.

- The prompt examples used the headings "Trends" and "Detail", which the title rule bans, and models copied them. The examples now name each section by its content, and the rule lists the generic headings models still wrote.
- The prompt now asks for the currency code in every money format, US dollars by default: `{type: "currency-compact", currency: "USD"}`. A plain `"currency"` format still prints dollars, whatever the data is in, and models used it for other currencies.
- A currency code that isn't three letters, such as `""` while its query loads, prints the number without a symbol. Before, the component failed to render.
