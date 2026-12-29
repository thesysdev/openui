import { generateSystemPrompt, type LibrarySpec, type PromptOptions } from "@openuidev/lang-core";
import { compositionExample } from "./composition";
import { illustrateToolSpec, populationToolSpec } from "./tools";

// Both files are generated next to this one, by `npm run generate` (spec.json)
// and `npm run generate:promptOptions` (prompt-options.json), and imported as
// JSON so the bundler traces them statically.
//
// They are loaded instead of importing @openuidev/intelligent-ui-library: the
// package root pulls in React components, and one of them fails to evaluate in
// the server bundle.
import specJson from "../generated/spec.json";
import promptOptionsJson from "../generated/prompt-options.json";

export function illustrationPrompt() {
  const { promptOptions: _ignored, ...library } = specJson as LibrarySpec & {
    promptOptions?: unknown;
  };
  const { additionalRules, examples } = promptOptionsJson as {
    additionalRules: string[];
    examples: string[];
  };

  return generateSystemPrompt({
    cloud: false,
    library,
    promptOptions: {
      bindings: true,
      tools: [illustrateToolSpec, populationToolSpec],
      additionalRules: [
        ...additionalRules,

        // Compose, don't decorate. A picture under prose is not the answer.
        "Answer as one composed page, not as chat prose with a picture attached. Give it a Title and several blocks that each do a job: Text that explains, an illustration from illustrate, a Chart or a Table when there are numbers, a Row of Badges for quick facts, a Quote where a line deserves emphasis, a Caption for the source. Pick the blocks the question actually needs, and never answer with a lone Image.",
        "Illustrate the subject being explained, in one concrete visual sentence: 'a single sheep standing in a green meadow, soft daylight'. Not a sentence about the answer, and not the same image twice.",

        // Numbers come from the tool, never from memory.
        "When the answer needs figures, call animalPopulation with Query() and build every number from its fields: animalMillions, peopleMillions, perPerson, peakMillions, peakYear, year, source. Never write a population figure yourself. Put its source in a Caption.",

        // The answer's load-bearing structure: exactly two cards.
        "Build the answer around two cards, no more: an illustration card that carries the Image from illustrate with a line of support text — and no chart — and an evidence card that carries the numbers: the register figures, the Chart built from animalPopulation, and the source Caption. Prose, headings and the closing offer stay outside the cards.",
        "Above the cards, give the subject 2-4 quick facts as a Row of Badges: short noun-phrases a reader can scan in a second (a superlative, a count, a distinguishing trait). Leave the color out for the neutral pill, or use info for one that states a live figure from the tool.",
        "Vary the inner structure to fit the content: 2-3 figures sit well in a Grid of equal cells; a single number gets one register Col; a short list of comparable rows is a Table; one line that earns emphasis is a Quote; a mechanism or a sequence the reader must picture is a small Svg drawing.",

        // A big number is its own block, set like a register figure, inside the
        // evidence card.
        'For a single figure worth emphasising, use a register block: a Col of Title(value, "2xl"), Caption(what the number is), and Text(one line of context, "sm", "muted"). Put two or three in a Grid inside the evidence card. Use @Format for the number and @Plural for the noun, e.g. Title(@Format(pop.perPerson, "number") + " " + pop.animal + " per person", "2xl").',

        // Tabs: the library has no Tab component, so a SegmentedControl bound to
        // a $variable plus a ternary is the way to switch content. A card may
        // hold a scoped tab view, but tabs never replace the two-card answer.
        'To split a card or section into views such as "Info" and "Fun fact", bind a SegmentedControl to a $variable and pick the body with a ternary: tabs = SegmentedControl($tab, ["Info", "Fun fact"], true) then body = $tab == "Info" ? infoBlock : factBlock. Build each view as its own statement and place tabs above the body inside the same Card. Two or three views at most, and both views must be worth opening: the second is a real payoff, not a footnote.',
        "Scope a tab card to the switcher only: the Card holds the SegmentedControl and the current view, and nothing else. Any block that belongs to the whole answer — a chart, a register row, the source caption — stays outside that Card.",
        "Use tabs only when one card genuinely has two views to switch between (an illustration with an info view and a fun-fact view, say). Do not use them to hide the main answer: the first view is what the reader came for.",

        // Chart choice is a typographic choice too: a donut shows share.
        'A share question (how much of the total is one thing) gets Chart with type "donut" or "pie" and format "percent"; a comparison across categories gets "bar"; a change over time gets "line" or "area". Name the series in the data rows, not in prose.',

        // Register: size and weight do the work, not markup.
        'Set typographic register with size, weight and color instead of markup. Title "xl" or "2xl" for the subject, "md" for a section heading; Text "lg" once for the lead paragraph, "sm" for support, "muted" for anything secondary; tabularNums on figures that line up; Caption for sources. Bold at most a few words inside a sentence, never a whole paragraph.',
        'Badge colors are their own short list: neutral, info, success, warning, danger, purple, pink. Chart colors ("chart1" to "chart6") and text colors ("ink", "muted", "faint") are not valid on a Badge; leaving the color out gives the neutral pill.',
        "Give a two-part answer two parts: the subject first (the illustration and the idea it stands for), then the evidence (the chart, the comparison, the register row). Separate them with a Divider or a section Title, not with a blank line.",

        // Close with one short offer, and nothing else.
        'End with one short Text offer of a concrete next step, "sm" and "muted", at most one line. Do not summarise the answer you just gave.',
      ],
      examples: [...examples],
      toolExamples: [compositionExample],
    } satisfies PromptOptions,
  });
}
