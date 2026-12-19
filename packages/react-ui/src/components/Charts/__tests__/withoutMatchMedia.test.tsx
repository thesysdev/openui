// @vitest-environment jsdom
import { PieChart as ReactComponentsPieChart } from "@openuidev/react-components";
import { useSystemThemeMode } from "@openuidev/react-components/theme";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PieChart } from "../PieChart";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

it.each([
  ["react-components", ReactComponentsPieChart],
  ["react-ui", PieChart],
] as const)("%s renders a donut chart without matchMedia", (_packageName, Chart) => {
  expect(window.matchMedia).toBeUndefined();

  act(() =>
    root.render(
      <Chart
        width={300}
        height={300}
        data={[
          { category: "A", value: 2 },
          { category: "B", value: 1 },
        ]}
        categoryKey="category"
        dataKey="value"
        variant="donut"
        legend={false}
      />,
    ),
  );

  expect(container.querySelector('svg[aria-label="Pie chart"] path')).not.toBeNull();
});

it("defaults the system theme to light without matchMedia", () => {
  function SystemTheme() {
    return <span>{useSystemThemeMode()}</span>;
  }

  expect(window.matchMedia).toBeUndefined();
  act(() => root.render(<SystemTheme />));
  expect(container.textContent).toBe("light");
});
