// @vitest-environment jsdom
import { Renderer } from "@openuidev/react-lang";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { onColor } from "../../shared/color";
import { bg, fgText } from "../../shared/props";
import { library } from "../library";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("uses the same table cells and measurement alignment in Markdown and Table", () => {
  const markdown = "|Name|Time|\\n|---|---|\\n|A|35 min|";
  const response = `root = Col([Table(["Name","Time"],[["A","35 min"]]),Markdown("${markdown}")])`;
  const host = document.createElement("div");
  host.innerHTML = renderToStaticMarkup(<Renderer library={library} response={response} />);
  const tables = host.querySelectorAll("table");
  expect(tables).toHaveLength(2);
  for (const table of tables) {
    const headers = table.querySelectorAll(".openui-table-head");
    expect(headers).toHaveLength(2);
    expect(headers[0].classList.contains("openui-table-head--align-right")).toBe(false);
    expect(headers[1].classList.contains("openui-table-head--align-right")).toBe(true);
    const cells = table.querySelectorAll(".openui-table-cell");
    expect(cells).toHaveLength(2);
    expect(cells[0].classList.contains("openui-table-cell--align-right")).toBe(false);
    expect(cells[1].classList.contains("openui-table-cell--align-right")).toBe(true);
  }
});

it("reserves the surface tint for fills and gives info its own accent", () => {
  expect(fgText("surface")).toEqual(fgText("ink"));
  expect(bg("surface")).not.toEqual(fgText("surface"));
  expect(fgText("info")).toContain("light-dark");
});

it("chooses the higher contrast ink on medium blue and deep teal", () => {
  expect(onColor("chart1").color).toBe("#000000");
  expect(onColor("#0f766e").color).toBe("#ffffff");
});

it("shows pie legend shares unless the chart asks for numbers", async () => {
  const legend = async (format: string) => {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    const data = '[{name:"A",v:1},{name:"B",v:3.14159}]';
    await act(async () =>
      root.render(
        <Renderer library={library} response={`root = Chart("pie", ${data}${format})`} />,
      ),
    );
    const text = host.textContent ?? "";
    await act(async () => root.unmount());
    host.remove();
    return text;
  };
  expect(await legend("")).toContain("24.1%");
  expect(await legend(', "name", ["v"], "percent")')).toContain("75.9%");
  const numbers = await legend(', "name", ["v"], "number")');
  expect(numbers).toContain("3.142");
  expect(numbers).not.toContain("%");
});

it("plots the measure, not an id column or a formatted amount, when no keys are named", async () => {
  const pie = async (args: string) => {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(async () =>
      root.render(<Renderer library={library} response={`root = Chart("pie", ${args})`} />),
    );
    const text = host.textContent ?? "";
    await act(async () => root.unmount());
    host.remove();
    return text;
  };
  const ids = '[{month:"Jan",id:"00123",sales:"12"},{month:"Feb",id:"00456",sales:"13"}]';
  expect(await pie(`${ids}, "month"`)).toContain("48.0%");
  const amountsFirst = await pie('[{sales:"$1,200",month:"Jan"},{sales:"$1,500",month:"Feb"}]');
  expect(amountsFirst).toContain("Jan");
  expect(amountsFirst).toContain("44.4%");
});
