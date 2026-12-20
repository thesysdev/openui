// @vitest-environment jsdom
import type { ActionEvent } from "@openuidev/react-lang";
import { Renderer } from "@openuidev/react-lang";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { library } from "../library";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mounted: Array<() => void> = [];
afterEach(() => {
  while (mounted.length) mounted.pop()!();
  vi.useRealTimers();
});

function mount(response: string, initialState?: Record<string, unknown>) {
  const events: ActionEvent[] = [];
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() =>
    root.render(
      createElement(Renderer, {
        response,
        library,
        initialState,
        onAction: (event: ActionEvent) => events.push(event),
      }),
    ),
  );
  mounted.push(() => {
    act(() => root.unmount());
    container.remove();
  });
  const button = (name: string) => {
    const found = [...container.querySelectorAll("button")].find(
      (b) => b.textContent?.trim() === name,
    );
    if (!found) throw new Error(`no button ${name}`);
    return found;
  };
  const inputs = () => [...container.querySelectorAll<HTMLInputElement>("input")];
  return {
    events,
    inputs,
    sent: () => events.map((e) => [e.humanFriendlyMessage, e.formState]),
    click: async (name: string) => {
      await act(async () => button(name).click());
    },
    type: (input: HTMLInputElement, value: string) =>
      act(() => {
        const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
        set.call(input, value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }),
    enter: async (input: HTMLInputElement) => {
      await act(async () => {
        input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      });
    },
  };
}

/** Moves the clock so the double-send guard sees separate clicks. */
const later = (ms: number) => vi.setSystemTime(Date.now() + ms);

describe("what a form sends", () => {
  it("keeps the submission scoped when the other form has been hidden", async () => {
    const ui = mount(
      `$show = true
$fb = ""
pay = Form([Input("", "Card number"), Button("Pay")])
feedback = Form([Input($fb, "Feedback"), Button("Send")])
root = Col([$show ? pay : null, Button("Hide", @Set($show, false)), feedback])`,
    );
    ui.type(ui.inputs()[0], "4242");
    await ui.click("Hide");
    ui.type(ui.inputs()[0], "great");
    await ui.click("Send");
    expect(ui.sent()).toEqual([["Send", { feedback: { $fb: { value: "great" } } }]]);
  });

  it("omits an edited conditional field while hidden and restores it when shown", async () => {
    const ui = mount(
      `$show = true
root = Form([Input("Ann","Name"), $show ? Input("", "Extra") : null, Button("Toggle", @Set($show, !$show)), Button("Send")])`,
    );
    ui.type(ui.inputs()[1], "old");
    await ui.click("Toggle");
    await ui.click("Send");
    expect(ui.events[0].formState?.root).toEqual({
      Name: { value: "Ann" },
      $show: { value: false },
    });
    await ui.click("Toggle");
    expect(ui.inputs()[1].value).toBe("old");
  });

  it("omits an edited field hidden by the same action in an inline form", async () => {
    const ui = mount(
      `$show = true
root = Card([Form([Input("Ann","Name"), $show ? Input("", "Extra") : null, Button("Send", Action([@Set($show, false), @ToAssistant("done")]))])])`,
    );
    ui.type(ui.inputs()[1], "old");
    await ui.click("Send");
    expect(ui.sent()).toEqual([
      ["done", { Form: { Name: { value: "Ann" }, $show: { value: false } } }],
    ]);
  });

  it("leaves a saved hidden answer out when reopening a named form", async () => {
    const ui = mount(
      `$show = false
root = Form([Input("Ann","Name"), $show ? Input("", "Extra") : null, Button("Send")])`,
      { root: { Extra: { value: "old" } } },
    );
    await ui.click("Send");
    expect(ui.sent()).toEqual([["Send", { root: { Name: { value: "Ann" } } }]]);
  });

  it("reads the computed total and quantity together at each send", async () => {
    const ui = mount(
      `$n = 1
root = Form([Input($n * 10, "Total", "number"), Button("Go", Action([@ToAssistant("before"), @Set($n, 2), @ToAssistant("after")]))])`,
    );
    await ui.click("Go");
    expect(ui.sent()).toEqual([
      ["before", { root: { Total: { value: 10 }, $n: { value: 1 } } }],
      ["after", { root: { Total: { value: 20 }, $n: { value: 2 } } }],
    ]);
  });

  it("sends a corrected binding immediately but suppresses an identical repeat", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const ui = mount(`$v = ""\nroot = Form([Input($v, "Name"), Button("Send")])`);
    ui.type(ui.inputs()[0], "hello");
    await ui.click("Send");
    later(100);
    ui.type(ui.inputs()[0], "world");
    await ui.click("Send");
    later(500);
    await ui.click("Send");
    expect(ui.events).toHaveLength(2);
    expect(ui.events[1].formState).toEqual({ root: { $v: { value: "world" } } });
  });

  it("sends only its own values beside another form (R01)", async () => {
    const ui = mount(
      `$fb = ""\npay = Form([Input("", "Card number"), Button("Pay", @ToAssistant("pay"))])\nfeedback = Form([Input($fb, "Feedback"), Button("Send feedback", @ToAssistant("feedback"))])\nroot = Col([pay, feedback])`,
    );
    ui.type(ui.inputs()[0], "4242");
    ui.type(ui.inputs()[1], "great");
    await ui.click("Send feedback");
    expect(ui.sent()).toEqual([["feedback", { feedback: { $fb: { value: "great" } } }]]);
  });

  it("sends a $variable as an earlier @Set in the same action left it (R02)", async () => {
    const ui = mount(
      `$plan = "Free"\nroot = Form([Input("a@b.co", "Email"), Button("Choose Pro", Action([@ToAssistant("before"), @Set($plan, "Pro"), @ToAssistant("after")]))])`,
    );
    await ui.click("Choose Pro");
    expect(ui.sent()).toEqual([
      ["before", { root: { Email: { value: "a@b.co" }, $plan: { value: "Free" } } }],
      ["after", { root: { Email: { value: "a@b.co" }, $plan: { value: "Pro" } } }],
    ]);
  });

  it("keeps an untouched computed field live and drops a hidden one after a send (R03)", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const ui = mount(
      `$n = 10\n$h = true\nroot = Form([Input($n + 2, "Calc", "number"), $h ? Input("", "Extra") : null, Button("Send", @ToAssistant("go")), Button("Twenty", @Set($n, 20)), Button("Hide", @Set($h, false))])`,
    );
    await ui.click("Send");
    await ui.click("Twenty");
    await ui.click("Hide");
    later(2000);
    await ui.click("Send");
    expect(ui.inputs()[0].value).toBe("22");
    expect(ui.sent()[1]).toEqual([
      "go",
      { root: { Calc: { value: 22 }, $n: { value: 20 }, $h: { value: false } } },
    ]);
  });

  it("sends an untouched SegmentedControl's value (R12)", async () => {
    const ui = mount(
      `root = Form([SegmentedControl("Weekly", ["Daily", "Weekly", "Monthly"]), Input("Ann", "Name"), Button("Send", @ToAssistant("send"))])`,
    );
    await ui.click("Send");
    expect(ui.sent()).toEqual([
      ["send", { root: { Choice: { value: "Weekly" }, Name: { value: "Ann" } } }],
    ]);
  });

  it("sends each of four quick, different clicks but a double click once (R14)", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const ui = mount(
      `$i = 0\n$names = ["Ann", "Bob", "Cy", "Di"]\nroot = Card([Button("Approve", Action([@ToAssistant("Approve " + $names[$i]), @Set($i, $i + 1)]))])`,
    );
    for (let k = 0; k < 4; k++) {
      await ui.click("Approve");
      later(600);
    }
    expect(ui.events.map((e) => e.humanFriendlyMessage)).toEqual([
      "Approve Ann",
      "Approve Bob",
      "Approve Cy",
      "Approve Di",
    ]);
    const form = mount(`root = Form([Input("Ann", "Name"), Button("Send", @ToAssistant("go"))])`);
    await form.click("Send");
    later(100);
    await form.click("Send");
    later(500);
    await form.click("Send");
    expect(form.events).toHaveLength(1);
  });

  it("sends a corrected page value a moment later, and a counted click each time", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const ui = mount(`root = Col([Input("", "Name"), Button("Send", @ToAssistant("go"))])`);
    ui.type(ui.inputs()[0], "A");
    await ui.click("Send");
    later(100);
    await ui.click("Send");
    later(100);
    ui.type(ui.inputs()[0], "B");
    await ui.click("Send");
    expect(ui.sent()).toEqual([
      ["go", { Name: { value: "A" } }],
      ["go", { Name: { value: "B" } }],
    ]);
    const counter = mount(
      `$n = 0\nroot = Col([Button("Go", Action([@Set($n, $n + 1), @ToAssistant("go")]))])`,
    );
    await counter.click("Go");
    later(100);
    await counter.click("Go");
    expect(counter.events).toHaveLength(2);
  });

  it("sends every step's answers from the last step of a wizard", async () => {
    const ui = mount(
      `$step = 1\nroot = Card([$step == 1 ? Form([Input("", "Your name"), Button("Next", @Set($step, 2))]) : null, $step == 2 ? Form([Input("", "Email"), Button("Submit", @ToAssistant("done"))]) : null])`,
    );
    ui.type(ui.inputs()[0], "Ann");
    await ui.click("Next");
    ui.type(ui.inputs()[0], "a@b.c");
    await ui.click("Submit");
    expect(ui.sent()).toMatchObject([
      ["done", { Form: { "Your name": { value: "Ann" }, Email: { value: "a@b.c" } } }],
    ]);
  });

  it("keeps each step's answer through Next and Back when one field swaps placeholders", async () => {
    const ui = mount(
      `$s = 0\nroot = Form([$s == 0 ? Input("", "", "text", "Your name") : Input("", "", "text", "Your city"), Button("Next", @Set($s, 1), "outline"), Button("Back", @Set($s, 0), "outline")])`,
    );
    ui.type(ui.inputs()[0], "Ann");
    await ui.click("Next");
    expect(ui.inputs()[0].value).toBe("");
    ui.type(ui.inputs()[0], "Paris");
    await ui.click("Back");
    expect(ui.inputs()[0].value).toBe("Ann");
    await ui.click("Next");
    expect(ui.inputs()[0].value).toBe("Paris");
  });

  it("keeps a form's value when the same form is hidden and shown again", async () => {
    const ui = mount(
      `$h = true\nroot = Card([$h ? Form([Input("", "Name"), Button("Send", @ToAssistant("go"))]) : Text("hidden"), Button("Toggle", @Set($h, !$h))])`,
    );
    ui.type(ui.inputs()[0], "Ann");
    await ui.click("Toggle");
    await ui.click("Toggle");
    expect(ui.inputs()[0].value).toBe("Ann");
  });

  describe("Enter in a text field (V10)", () => {
    const enter = async (code: string, text?: string) => {
      const ui = mount(code);
      if (text) ui.type(ui.inputs()[0], text);
      await ui.enter(ui.inputs()[0]);
      return ui.events.map((e) => e.humanFriendlyMessage);
    };
    const subscribe = `$e = ""\nroot = Form([Input($e, "Email"), Row([Button("Subscribe", @ToAssistant("subscribe"), "solid", null, null, null, $e == ""), Button("No thanks", @ToAssistant("no thanks"), "outline")])])`;

    it("presses nothing while the primary button is disabled, and it once enabled", async () => {
      expect(await enter(subscribe)).toEqual([]);
      expect(await enter(subscribe, "a@b.co")).toEqual(["subscribe"]);
    });

    it("never presses a ghost, outline or danger button", async () => {
      expect(
        await enter(
          `$s = 1\nroot = Form([Input("", "Email"), Row([Button("Next", @Set($s, 2)), Button("Ask for help", @ToAssistant("I need help"), "ghost")])])`,
        ),
      ).toEqual([]);
      expect(
        await enter(
          `root = Form([Input("", "Password"), Button("Delete my account", @ToAssistant("delete"), "solid", "danger")])`,
        ),
      ).toEqual([]);
      expect(
        await enter(
          `root = Form([Input("", "Name"), Button("Send", @ToAssistant("send"), "outline")])`,
        ),
      ).toEqual([]);
    });

    it("submits only the nearest form, and nothing while that form is invalid", async () => {
      const nested = (value: string) =>
        `root = Form([Input("o", "Outer"), Form([Input("${value}", "Inner", "text", "", {required: true}), Button("InnerSend", @ToAssistant("inner"))]), Button("OuterSend", @ToAssistant("outer"))])`;
      for (const [value, sent] of [
        ["x", ["inner"]],
        ["", []],
      ] as const) {
        const ui = mount(nested(value));
        await ui.enter(ui.inputs()[1]);
        expect(ui.events.map((e) => e.humanFriendlyMessage)).toEqual(sent);
        await ui.enter(ui.inputs()[0]);
        expect(ui.events.map((e) => e.humanFriendlyMessage)).toEqual([...sent, "outer"]);
      }
    });

    it("presses the one primary sender beside a Cancel", async () => {
      expect(
        await enter(
          `root = Form([Input("", "Name"), Row([Button("Cancel", @ToAssistant("cancel"), "outline"), Button("Send", @ToAssistant("send"))])])`,
          "Ann",
        ),
      ).toEqual(["send"]);
    });
  });
});

describe("a field bound to an item that shares its label with a plain field", () => {
  const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 20))));
  const program = `$f = {name: "Ann"}
$v = "plain"
root = Col([$v == "plain" ? Input("", "Name") : Input($f.name, "Name"), Text("name=" + $f.name + ";"), Button("ToBound", @Set($v, "bound")), Button("ToPlain", @Set($v, "plain"))])`;

  it("keeps both answers when the view switches", async () => {
    const ui = mount(program);
    ui.type(ui.inputs()[0], "Other");
    await ui.click("ToBound");
    await settle();
    expect(ui.inputs()[0].value).toBe("Ann");
    expect(document.body.textContent).toContain("name=Ann;");
    await ui.click("ToPlain");
    await settle();
    expect(ui.inputs()[0].value).toBe("Other");
  });

  it("still moves a value restored from before item bindings into the item", async () => {
    const ui = mount(
      '$f = {name: "Ann"}\nroot = Col([Input($f.name, "Name"), Text("name=" + $f.name + ";")])',
      { Name: { value: "Saved", componentType: "Input" } },
    );
    await settle();
    expect(ui.inputs()[0].value).toBe("Saved");
    expect(document.body.textContent).toContain("name=Saved;");
  });
});

it("recalculates a formula default as soon as it is reset", async () => {
  const ui = mount(
    `$base = 3\n$sq = @Round($base * $base)\nroot = Col([Input($base, "Base", "number"), Input($sq, "Square", "number"), Text("sq=" + $sq + ";"), Button("Reset", @Reset($sq))])`,
  );
  ui.type(ui.inputs()[1], "100");
  ui.type(ui.inputs()[0], "5");
  expect(document.body.textContent).toContain("sq=100;");
  await ui.click("Reset");
  expect(document.body.textContent).toContain("sq=25;");
  expect(ui.inputs()[1].value).toBe("25");
  ui.type(ui.inputs()[0], "6");
  expect(document.body.textContent).toContain("sq=36;");
});

it("shows and sends a number set from outside over an unreadable draft", async () => {
  const ui = mount(
    `$n = 5\nroot = Form([Input($n, "Qty", "number"), Button("Reset", @Set($n, 10)), Button("Send", @ToAssistant("go"))])`,
  );
  ui.type(ui.inputs()[0], "bad");
  act(() => {
    ui.inputs()[0].focus();
    ui.inputs()[0].blur();
  });
  await ui.click("Reset");
  expect(ui.inputs()[0].value).toBe("10");
  await ui.click("Send");
  expect(ui.sent()).toHaveLength(1);
  ui.type(ui.inputs()[0], "1.");
  expect(ui.inputs()[0].value).toBe("1.");
  ui.type(ui.inputs()[0], "");
  expect(ui.inputs()[0].value).toBe("");
});

it("reads commas only as thousands separators in a number field", async () => {
  const typed = async (text: string) => {
    const ui = mount(
      'root = Form([Input("", "Amount", "number"), Button("Send", @ToAssistant("go"))])',
    );
    ui.type(ui.inputs()[0], text);
    await ui.click("Send");
    return ui.sent().map(([, state]) => state);
  };
  expect(await typed("12,345.67")).toEqual([{ root: { Amount: { value: 12345.67 } } }]);
  expect(await typed("1,00,000")).toEqual([{ root: { Amount: { value: 100000 } } }]);
  expect(await typed("2,50")).toEqual([]);
  expect(await typed("1,2,3")).toEqual([]);
});

it("shows the year a date picker holds, even before 100", async () => {
  mount('root = Form([DatePicker("0099-01-01", "Date")])');
  expect(document.body.textContent).toContain("Jan 1, 0099");
  expect(document.body.textContent).not.toContain("1999");
});

it("holds back a required radio group whose chosen option was removed", async () => {
  const ui = mount(
    `$city = "Lyon"\n$set = "fr"\nroot = Form([RadioGroup($city, $set == "fr" ? ["Paris", "Lyon"] : ["Rome", "Milan"], "City", null, {required: true}), Button("Swap", @Set($set, "it")), Button("Send", @ToAssistant("go"))])`,
  );
  await ui.click("Send");
  expect(ui.sent()).toHaveLength(1);
  vi.useFakeTimers({ toFake: ["Date"] });
  later(2000);
  await ui.click("Swap");
  await ui.click("Send");
  expect(ui.sent()).toHaveLength(1);
});

it("keeps a $variable when a form is named like it", async () => {
  const ui = mount(
    `$profile = "guest"\nroot = Col([Form("$profile", [Input("", "Name"), Button("Send", @ToAssistant("go"))]), Text("p=" + $profile + ";")])`,
  );
  ui.type(ui.inputs()[0], "Ann");
  expect(document.body.textContent).toContain("p=guest;");
  await ui.click("Send");
  expect(ui.sent()).toEqual([["go", { profile: { Name: { value: "Ann" } } }]]);
});

it("resets a timer to the duration set after it started", async () => {
  vi.useFakeTimers();
  const ui = mount(
    `$mode = "Focus"\n$secs = 1500\nroot = Col([Button("Break", Action([@Set($mode, "Break"), @Set($secs, 300)])), Timer($secs, $mode), Text("s=" + $secs + ";")])`,
  );
  await ui.click("Start");
  await act(async () => void vi.advanceTimersByTime(2000));
  await ui.click("Pause");
  expect(document.body.textContent).toContain("s=1498;");
  await ui.click("Break");
  await ui.click("Start");
  await act(async () => void vi.advanceTimersByTime(3000));
  expect(document.body.textContent).toContain("s=297;");
  await ui.click("Reset");
  expect(document.body.textContent).toContain("s=300;");
});

it("asks for no canvas where a Slider's marks have no layout to measure", () => {
  const getContext = vi.spyOn(HTMLCanvasElement.prototype, "getContext");
  mount(
    '$v = 5\nroot = Slider($v, 0, 10, 1, "Level", null, [{value: 0, label: "Zero"}, {value: 10, label: "Ten"}])',
  );
  expect(document.querySelectorAll(".openui-intelligent-slider-mark")).toHaveLength(2);
  expect(getContext).not.toHaveBeenCalled();
  getContext.mockRestore();
});

it("holds back a send whose earlier step emptied a required field", async () => {
  const ui = mount(
    `$name = "Ada"\n$seen = false\nroot = Form([Input($name, "Name", "text", "", {required: true}), Button("Clear", Action([@Set($name, ""), @ToAssistant("cleared")])), Button("Mark", Action([@Set($seen, true), @ToAssistant("marked")]))])`,
  );
  await ui.click("Clear");
  expect(ui.sent()).toEqual([]);
  expect(ui.inputs()[0]!.value).toBe("");
  expect(ui.inputs()[0]!.getAttribute("aria-invalid")).toBe("true");
  await ui.type(ui.inputs()[0]!, "Bob");
  await ui.click("Mark");
  expect(ui.sent().map(([message]) => message)).toEqual(["marked"]);
  expect(JSON.stringify(ui.sent()[0]![1])).toContain("Bob");
});
