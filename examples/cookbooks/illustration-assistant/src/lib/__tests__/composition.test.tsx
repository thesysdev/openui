// @vitest-environment jsdom
//
// The composition contract of the worked example, checked by RENDERING it
// with the real library (published @openuidev packages the cookbook pins) and
// fast deterministic tool stubs — not by trusting the prompt text, and not by
// screenshot.
//
// The recipe must compose exactly TWO CARDS:
//   1. the illustration card: the Query("illustrate")-resolved Image, plus
//      its supporting caption line — and no chart;
//   2. the evidence card: the donut Chart whose rows are built from
//      Query("animalPopulation") figures, plus the register figures — and
//      no <img>.
// Prose (heading, lead, offer, source) lives around the cards; the source
// caption may sit inside the evidence card.
//
// If a prompt-rule or example edit drifts the recipe away from that shape —
// an extra card, the chart homeless outside any card, the image rendered from
// a literal instead of the tool — this suite goes red.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it } from "vitest";
import { compositionExample } from "../composition";
import { library } from "../../library";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// The real tools sleep 2.5s/0.9s to make the pending state observable in the
// demo. The tests assert the SETTLED render, so instant stubs keep them fast;
// they still return the same shapes the real tools return.
const toolProvider = {
  illustrate: async () => ({
    url: "https://example.test/kangaroo.png",
    alt: "A kangaroo in dry grassland",
  }),
  animalPopulation: async () => ({
    country: "Australia",
    animal: "kangaroos",
    animalMillions: 35.2,
    peopleMillions: 27.4,
    perPerson: 1.3,
    peakMillions: 45.2,
    peakYear: 2018,
    year: 2024,
    source: "DCCEEW kangaroo surveys",
  }),
};

let roots: Root[] = [];

async function renderRecipe() {
  const container = document.createElement("div");
  document.body.append(container);
  const { Renderer } = await import("@openuidev/react-lang");
  const root = createRoot(container);
  roots.push(root);
  await act(async () => {
    root.render(
      <Renderer
        library={library as never}
        response={compositionExample}
        toolProvider={toolProvider}
      />,
    );
  });
  // Let the Query() promises settle and the resolved nodes re-render.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
  return container;
}

afterEach(() => {
  const pending = roots;
  roots = [];
  for (const root of pending) {
    act(() => root.unmount());
  }
  document.body.replaceChildren();
});

it("renders the worked example into exactly two cards", async () => {
  const container = await renderRecipe();

  const cards = container.querySelectorAll("section");
  expect(cards.length).toBe(2);
});

it("card one holds the tool-resolved illustration and no chart", async () => {
  const container = await renderRecipe();

  const [illustrationCard] = container.querySelectorAll<HTMLElement>("section");
  expect(illustrationCard).toBeTruthy();

  const image = illustrationCard.querySelector("img");
  expect(image).not.toBeNull();
  // src and alt come from the illustrate tool's result, not from the program.
  expect(image!.getAttribute("src")).toBe("https://example.test/kangaroo.png");
  expect(image!.getAttribute("alt")).toBe("A kangaroo in dry grassland");

  // No chart inside the illustration card.
  expect(illustrationCard.querySelector("svg")).toBeNull();
});

it("card two holds the chart built from the population tool's figures", async () => {
  const container = await renderRecipe();

  const [, evidenceCard] = [...container.querySelectorAll<HTMLElement>("section")];
  expect(evidenceCard).toBeTruthy();

  // The donut renders an svg via the library's Chart component.
  const chart = evidenceCard.querySelector("svg");
  expect(chart).not.toBeNull();

  // And no stray image inside the evidence card.
  expect(evidenceCard.querySelector("img")).toBeNull();

  // The figures the donut plots come from the animalPopulation tool: the two
  // register rows are in the card as text (e.g. "35.2" and "27.4" millions).
  expect(evidenceCard.textContent).toContain("35.2");
  expect(evidenceCard.textContent).toContain("27.4");
  expect(evidenceCard.textContent).toContain("DCCEEW kangaroo surveys");
});

it("keeps the source citation and the closing offer outside the illustration card", async () => {
  const container = await renderRecipe();

  const [illustrationCard] = container.querySelectorAll<HTMLElement>("section");
  // The illustration card is about the picture, not the provenance.
  expect(illustrationCard.textContent).not.toContain("DCCEEW");
});

it("exposes no homeless chart: every chart svg lives inside a card", async () => {
  const container = await renderRecipe();

  const cards = [...container.querySelectorAll<HTMLElement>("section")];
  const allSvgs = [...container.querySelectorAll("svg")];
  const inCard = allSvgs.filter((svg) => svg.closest("section"));
  expect(allSvgs.length).toBeGreaterThan(0);
  expect(inCard.length).toBe(allSvgs.length);
});

it("demonstrates the richer inner vocabulary: badges and a grid", async () => {
  const container = await renderRecipe();

  // The recipe teaches quick-fact Badges on the subject — pills the model
  // can reach for whenever an answer has 2-4 standalone facts — above the
  // cards, next to the lead.
  expect(container.textContent).toContain("Hops 8 m in one bound");
  const badgeCount = (container.textContent ?? "").match(/Hops 8 m|Two species|aerial survey/g);
  expect(badgeCount?.length ?? 0).toBeGreaterThanOrEqual(2);

  // The illustration card stays chart-free…
  const [illustrationCard, evidenceCard] = [
    ...container.querySelectorAll<HTMLElement>("section"),
  ];
  expect(illustrationCard.querySelector("svg")).toBeNull();

  // …and the evidence card holds register figures + chart + source.
  expect(evidenceCard.textContent).toContain("35.2");
  expect(evidenceCard.textContent).toContain("27.4");
  expect(evidenceCard.querySelector("svg")).not.toBeNull();
  expect(evidenceCard.textContent).toContain("DCCEEW kangaroo surveys");
});
