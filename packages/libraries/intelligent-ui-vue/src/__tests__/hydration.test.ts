/**
 * Programs drawn on a server and taken over in the browser. Vue must find what it would have drawn
 * itself, and the page must end up as it is without a server.
 */
import { Renderer } from "@openuidev/vue-lang";
import { beforeAll, expect, it, vi } from "vitest";
import { createSSRApp, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { library } from "../index";
import { lines, readPage } from "./harness/page";
import { reference } from "./harness/reference";
import { hydrate, isBuilt, preload, settle, start } from "./harness/vue";

const { header, cases } = reference("programs");
start(header.clock);
const programs = cases.filter(({ source }) => isBuilt(source));
const html: string[] = [];

beforeAll(async () => {
  // Nothing has loaded yet, so this draws what a server does: no icons, and formulas as source.
  vi.stubGlobal("window", undefined);
  for (const { source } of programs)
    html.push(
      await renderToString(
        createSSRApp({ render: () => h(Renderer, { response: source, library }) }),
      ),
    );
  vi.unstubAllGlobals();
  expect(typeof window).toBe("object");
  // The browser has them at once, which is where the two could differ.
  await preload(programs.map(({ page }) => page));
}, 60_000);

/** A paragraph in a drawing's group: a browser reading the HTML moves it out of the <svg>. */
const MOVED = ["G: children mixed"];

it("takes them over without a difference", async () => {
  const errors = vi.spyOn(console, "error").mockImplementation(() => {});
  const different: string[] = [];
  for (let from = 0; from < programs.length; from += 60) {
    const views = programs
      .slice(from, from + 60)
      .map((program, i) => ({ program, ...hydrate(program.source, html[from + i]) }));
    await settle();
    for (const { program, host, warnings, close } of views) {
      // Vue's server writes an empty style where there is none.
      const page = readPage(host).replaceAll(' style=""', "");
      close();
      if (warnings.length) different.push(program.name);
      // Vue draws again what it finds different, so the page is right either way.
      if (page !== program.page) expect(lines(page), program.name).toEqual(lines(program.page));
    }
  }
  expect(different).toEqual(MOVED);
  // What Vue says for a page with a difference. The renderer reports mistakes in a program itself.
  const said = errors.mock.calls.flat().filter((one) => !String(one).startsWith("[openui]"));
  expect(said).toEqual(MOVED.map(() => "Hydration completed but contains mismatches."));
  errors.mockRestore();
}, 60_000);
