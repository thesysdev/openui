// @vitest-environment node
/** The programs draw in a Node without a page, as on a server. */
import { Renderer } from "@openuidev/vue-lang";
import { expect, it } from "vitest";
import { createSSRApp, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { library } from "../index";
import { reference } from "./harness/reference";
import { isBuilt } from "./harness/uses";

const { cases } = reference("programs");
const programs = cases.filter(({ source }) => isBuilt(source));

it("draws them all without a warning", async () => {
  expect(typeof document).toBe("undefined");
  for (const { name, source, page } of programs) {
    const warnings: string[] = [];
    const app = createSSRApp({ render: () => h(Renderer, { response: source, library }) });
    app.config.warnHandler = (message) => void warnings.push(message);
    const html = await renderToString(app);
    // A program with a mistake at its root draws nothing, in React too.
    if (page) expect(html, name).toContain("aria-busy");
    else expect(html, name).toBe("<!---->");
    expect(warnings, name).toEqual([]);
  }
}, 60_000);
