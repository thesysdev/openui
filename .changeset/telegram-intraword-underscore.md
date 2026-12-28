---
"@openuidev/channels": patch
---

Telegram `richText` keeps an underscore inside a word as text. `MAX_RETRIES and API_KEY` or `first_name / last_name` no longer turn the text between two such underscores into italics; `_italic_` still works.
