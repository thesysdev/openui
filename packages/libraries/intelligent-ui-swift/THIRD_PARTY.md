# Third-party material

## Lucide icons

`Sources/OpenUIIntelligentUI/Lucide/catalog.json` holds the vector artwork and
icon names of [Lucide](https://lucide.dev), as the npm package
`lucide-react` 0.562.0 ships them (the version upstream's
`@openuidev/react-components` IconWrapper loads). Icon and Badge draw from it.

- Licence: ISC for Lucide, with MIT for the portions derived from Feather. The
  full text ships beside the catalog in `Lucide/LICENSE.txt` and is bundled with
  it.
- How it was made: openui-rs's `scripts/lucide-artwork.mjs`
  (`bun --no-install scripts/lucide-artwork.mjs /path/to/lucide-react`) reads
  the package's `dynamicIconImports` and writes each icon's SVG children
  (`artwork`), every wire name and alias (`names`) and one winner per word
  multiset for upstream's name permutations (`permutations`). Both files are
  copied here unchanged from openui-rs at f6ba4c69.
- Approved for bundling by the maintainer.
