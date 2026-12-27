// Telegram richText: light inline markdown to Rich Message text nodes.
import assert from "node:assert/strict";
import { test } from "vitest";
import { richText } from "../telegram";

test("richText converts each inline format", () => {
  assert.deepEqual(richText("a **b** *c* _d_ `e` [f](https://g.test)"), [
    "a ",
    { type: "bold", text: "b" },
    " ",
    { type: "bold", text: "c" },
    " ",
    { type: "italic", text: "d" },
    " ",
    { type: "code", text: "e" },
    " ",
    { type: "url", text: "f", url: "https://g.test" },
  ]);
});

test("richText keeps underscores inside words as text", () => {
  assert.equal(richText("Set MAX_RETRIES and API_KEY"), "Set MAX_RETRIES and API_KEY");
  assert.equal(richText("first_name / last_name"), "first_name / last_name");
});

test("richText still reads _italic_ next to punctuation", () => {
  assert.deepEqual(richText("(_note_), done"), ["(", { type: "italic", text: "note" }, "), done"]);
  assert.deepEqual(richText("_my_var_"), { type: "italic", text: "my_var" });
});
