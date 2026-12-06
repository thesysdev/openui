// react-ui's library spec (openuiLibrary.toSpec()) for SpecSchemaTest, which runs it at test time:
//   node library.mjs [reactUiDir] [out.json]
// reactUiDir (or OPENUI_REACT_UI) is a folder whose package.json resolves @openuidev/react-ui, by default
// this repository's packages/react-ui after pnpm install and its build. Without out.json it prints.
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const reactUi = process.argv[2] || process.env.OPENUI_REACT_UI || new URL("../../../../../../react-ui", import.meta.url).pathname;
const { openuiLibrary } = createRequire(join(reactUi, "package.json"))("@openuidev/react-ui/genui-lib");
const spec = JSON.stringify(openuiLibrary.toSpec(), null, 2) + "\n";
if (process.argv[3]) writeFileSync(process.argv[3], spec);
else process.stdout.write(spec);
