/** Every Markdown text of OpenUI's fixtures looks the same as with React. */
import { beforeAll, expect, it } from "vitest";
import { h } from "vue";
import { Markdown } from "../components/Markdown/Markdown";
import { lines, readPage } from "./harness/page";
import { reference } from "./harness/reference";
import { mount, preload, settle, start } from "./harness/vue";

const { header, cases } = reference("markdown");
start(header.clock);
const SIZE = 250;

beforeAll(() => preload(cases.map(({ page }) => page)), 60_000);

it.each(Array.from({ length: Math.ceil(cases.length / SIZE) }, (_, i) => i * SIZE))(
  "texts from %i",
  async (from) => {
    const some = cases.slice(from, from + SIZE);
    const view = mount(() =>
      some.map(({ source }, key) => h("section", { key }, h(Markdown, { text: source }))),
    );
    await settle();
    for (const [i, { label, page }] of some.entries()) {
      const drawn = readPage(view.host.children[i]);
      if (drawn !== page) expect(lines(drawn), label).toEqual(lines(page));
    }
    view.close();
    expect(view.warnings).toEqual([]);
  },
  60_000,
);
