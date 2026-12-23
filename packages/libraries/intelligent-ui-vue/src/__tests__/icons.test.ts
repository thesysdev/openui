import { describe, expect, it } from "vitest";
import { iconName, loadedIcon, loadIcon } from "../common/react-components/icons";
import { aliases, icons } from "../common/react-components/lucideIcons";
import { reference } from "./harness/reference";

const { cases } = reference("icons");

describe("icon names", () => {
  it("covers every name the React library accepts", () => {
    const known = [...Object.keys(icons), ...Object.keys(aliases)];
    const recorded = new Set(cases.map((one) => one.name));
    expect(known).toHaveLength(1912);
    expect(known.filter((name) => !recorded.has(name))).toEqual([]);
  });

  it("finds the same icon, also with the words in another order", async () => {
    const found = await Promise.all(
      cases.map(async ({ name }) => ({ name, class: (await loadIcon(name))?.className })),
    );
    expect(found).toEqual(cases.map(({ name, class: className }) => ({ name, class: className })));
  }, 30_000);

  it.each([
    ["MapPin", "map-pin"],
    ["map_pin", "map-pin"],
    ["map pin", "map-pin"],
    ["Grid2x2", "grid-2x2"],
    ["map-pin-nonsense", "map-pin"],
    ["alarm-check", "alarm-clock-check"],
    ["constructor", undefined],
    ["../x", undefined],
  ])("reads %s as %s", (name, icon) => expect(iconName(name)).toBe(icon));

  it("falls back to a dot for a name it does not know, and does not remember it as that name", async () => {
    expect((await loadIcon("no-such-icon-at-all"))?.className).toBe("lucide lucide-circle-dot");
    expect(loadedIcon("no-such-icon-at-all")).toBeUndefined();
  });
});
