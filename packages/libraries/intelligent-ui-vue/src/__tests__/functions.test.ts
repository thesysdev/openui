// @vitest-environment node
import * as core from "@openuidev/lang-core";
import * as runtime from "@openuidev/lang-core/runtime";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { functions } from "../common/lib/functions";
import { evaluateCalls, type Answer } from "./harness/calls";
import { seededRandom } from "./harness/page";
import { recordedWith, reference } from "./harness/reference";
import { prepareWindow } from "./harness/window";

const { header, zones, seed, cases } = reference("functions");
const RealDate = globalThis.Date;
const zone = process.env["TZ"];
beforeAll(
  () => void prepareWindow(globalThis as unknown as Window & typeof globalThis, header.clock),
);
afterAll(() => {
  globalThis.Date = RealDate;
  process.env["TZ"] = zone;
});

describe.each(zones)("in %s", (name) => {
  it("answers every recorded call as the React library does", () => {
    process.env["TZ"] = name;
    const wanted = cases.filter((one) => !one.zone || one.zone === name);
    const answers = evaluateCalls({ ...core, ...runtime }, functions, wanted, () =>
      seededRandom(seed),
    );
    const wrong = wanted.flatMap(({ zone: _, ...want }, i) => {
      const got = JSON.parse(JSON.stringify(answers[i])) as Answer;
      return JSON.stringify(got) === JSON.stringify(want) ? [] : [{ want, got }];
    });
    expect(wanted.length).toBeGreaterThan(2000);
    expect(new Set(wanted.map((one) => one.function)).size).toBe(Object.keys(functions).length);
    expect(wrong, recordedWith(header)).toEqual([]);
  }, 60_000);
});
