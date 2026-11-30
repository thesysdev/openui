import { componentGroups, library as intelligentLibrary } from "@openuidev/intelligent-ui-library";
import { createLibrary } from "@openuidev/react-lang";

// Stock Intelligent UI library; the demo changes nothing here — the
// generation capability comes from the illustrate Query tool + prompt rules.
export const library = createLibrary({
  root: intelligentLibrary.root,
  componentGroups,
  functions: Object.values(intelligentLibrary.functions),
  components: Object.values(intelligentLibrary.components),
});
