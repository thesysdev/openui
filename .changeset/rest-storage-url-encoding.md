---
"@openuidev/react-headless": patch
---

`restStorage` URL-encodes the list cursor and thread ids. A cursor such as `2026-01-01T00:00:00+00:00` no longer reaches the server with its `+` read as a space, and an id containing `/`, `?` or `#` no longer changes the request path.
