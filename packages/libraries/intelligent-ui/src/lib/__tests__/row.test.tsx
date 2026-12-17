// @vitest-environment jsdom
import { Renderer } from "@openuidev/react-lang";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { library } from "../library";

it("connects numbered steps and keeps ordinary row dividers vertical", () => {
  const response = `root = Col([
    Row([Text("1"), Divider(), Text("2"), Divider(), Text("3")]),
    Row([Box([Text("1")], null, null, null, "ink", "full"), Divider(), Box([Text("2")], null, null, null, "ink", "full")]),
    Row([Text("Income"), Divider(), Text("Cost")]),
    Row([Text("10"), Divider(), Text("20")])
  ])`;
  const container = document.createElement("div");
  container.innerHTML = renderToStaticMarkup(createElement(Renderer, { response, library }));
  const rows = container.querySelectorAll(".openui-intelligent-row");
  expect([...rows].map((row) => row.hasAttribute("data-steps"))).toEqual([
    true,
    true,
    false,
    false,
  ]);
});
