---
"@openuidev/react-ui": patch
---

Refreshed the default look of `LiveArtifactRenderer`:

- The preview card shows the title over a row of tags: a kind tag (`Preview`'s new `kind` prop, default "Dashboard") and a status tag with a dot. The status reads Building, Updating, Loading data (amber), Failed (red, with the reason on hover), Ready, or Updated for a few seconds after an edit lands (green). A round spinner sits on the right while it loads. The build feed no longer shows in the card.
- The open panel uses the theme's surface color (`--openui-foreground`) instead of the page background.
- The error alert has a red icon, a bold heading (`Error`'s new `title` prop, default "Something went wrong") and the message in red, Try again as a text link, and a dismiss button.
- The bar title and the error alert line up with the content's side padding, set by the new `--openui-artifact-inset` CSS variable (default 24px).
