# Third-party material

## Lucide icons

`src/main/resources/com/openui/intelligentui/lucide/catalog.json` holds the vector artwork and icon
names of [Lucide](https://lucide.dev), as the npm package `lucide-react` 0.562.0 ships them (the
version upstream's `@openuidev/react-components` IconWrapper loads). Icon, IconButton, Button, Badge
and List draw from it.

- Licence: ISC for Lucide, with MIT for the portions derived from Feather. The full text ships beside
  the catalog in `lucide/LICENSE.txt` and is packaged with it in the library's jar.
- How it was made: openui-rs's `scripts/lucide-artwork.mjs` reads the package's `dynamicIconImports`
  and writes each icon's SVG children (`artwork`), every wire name and alias (`names`) and one winner
  per word multiset for upstream's name permutations (`permutations`). Both files are copied unchanged
  from the Swift port (`intelligent-ui-swift/Sources/OpenUIIntelligentUI/Lucide/`), which took them
  from openui-rs at f6ba4c69.
- Approved for bundling by the maintainer (as for the Swift port).
