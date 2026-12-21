// @vitest-environment jsdom
import { Renderer } from "@openuidev/react-lang";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { HtmlView } from "../../components/HtmlView";
import { toNumber } from "../Chart";
import { library } from "../library";

function render(code: string) {
  const host = document.createElement("div");
  host.innerHTML = renderToStaticMarkup(<Renderer library={library} response={"root = " + code} />);
  return host;
}

it("renders numeric labels and a decorative image without alt text", () => {
  const host = render('Col([Title(2024),Badge(3),Text(0),Image("https://example.org/test.png")])');
  expect(host.textContent).toContain("202430");
  expect(host.querySelector("img")?.alt).toBe("");
});

it("recognises icon markers while retaining times and symbols", () => {
  const host = render(
    'List([ListItem("Web",null,"globe"),ListItem("Mail",null,"✓"),ListItem("Meet",null,"09:00")])',
  );
  expect(host.querySelector('[aria-label="globe"]')).not.toBeNull();
  expect(host.textContent).not.toContain("globe");
  expect(host.textContent).toContain("✓");
  expect(host.textContent).toContain("09:00");
});

it("leaves prices alone when rendering inline math", () => {
  const escaped = JSON.stringify("\\(\\sin(x)/x\\) and $$x^3$$");
  const host = render(`Col([Title("Result: $x^2$"),Text("Prices $3 to $5"),Text(${escaped})])`);
  expect(host.textContent).not.toContain("\\(");
  expect(host.textContent).not.toContain("$$");
  expect(host.textContent).not.toContain("$x^2$");
  expect(host.textContent).toContain("Prices $3 to $5");
});

it("does not request presentation access for embedded videos", () => {
  const frame = render('YouTube("dQw4w9WgXcQ")').querySelector("iframe");
  expect(frame).not.toBeNull();
  expect(frame?.getAttribute("sandbox")?.split(" ")).not.toContain("allow-presentation");
});

it("reads compact currency and grouped values without accepting malformed data", () => {
  expect(
    ["$1.2k", "$2.5M", "1,50,000", "1,000,000", "12,34", "1e999", "−₹2.5k"].map(toNumber),
  ).toEqual([1200, 2500000, 150000, 1000000, null, null, -2500]);
});

it("sends only explicit numeric updates to a sandboxed page without reloading it", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  try {
    const show = (data?: Record<string, number>) =>
      act(() => {
        root.render(<HtmlView html="<p>Test</p>" height={100} data={data} />);
      });
    show();
    const frame = host.querySelector("iframe")!;
    expect(frame.getAttribute("sandbox")).toBe("allow-scripts");
    const post = vi.spyOn(frame.contentWindow!, "postMessage").mockImplementation(() => {});
    show({ level: 5, invalid: NaN });
    expect(post).toHaveBeenCalledWith({ level: 5 }, "*");
    show({ level: 6 });
    expect(host.querySelector("iframe")).toBe(frame);
    expect(post).toHaveBeenLastCalledWith({ level: 6 }, "*");
    post.mockRestore();
  } finally {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});

it("embeds only YouTube addresses and whole video ids", () => {
  const src = (video: string) =>
    render(`YouTube("${video}")`).querySelector("iframe")?.getAttribute("src") ?? null;
  const embed = "https://www.youtube-nocookie.com/embed/abcdefghijk";
  for (const video of [
    "abcdefghijk",
    "https://youtu.be/abcdefghijk",
    "youtube.com/watch?v=abcdefghijk",
    "https://m.youtube.com/shorts/abcdefghijk",
    "https://www.youtube.com/live/abcdefghijk",
    "https://www.youtube-nocookie.com/embed/abcdefghijk",
  ])
    expect(src(video)).toBe(embed);
  expect(src("https://www.youtube.com/live/abcdefghijk?t=90")).toBe(embed + "?start=90");
  for (const video of [
    "https://example.org/live/abcdefghijk",
    "https://example.org/v/abcdefghijk",
    "https://example.org/embed/abcdefghijk",
    "https://example.org/?v=abcdefghijk",
    "https://notyoutube.com/embed/abcdefghijk",
    "https://youtube.com.example.org/embed/abcdefghijk",
    "https://youtu.be/abcdefghijkLMNOP",
  ])
    expect(src(video)).toBeNull();
});

it("keeps the cells of a Markdown table row that is wider than its header", () => {
  const host = render('Markdown("|A|B|\\n|---|---|\\n|1|2|3|")');
  expect([...host.querySelectorAll("td")].map((cell) => cell.textContent)).toEqual(["1", "2", "3"]);
  expect(host.querySelectorAll("th")).toHaveLength(3);
});

it("reads dollar signs in ranges, paths and lists as text, not math", () => {
  for (const text of ["5$-10$ each", "$HOME/$USER", "$a,$b", "US$5 or CA$6"]) {
    const host = render(`Text(${JSON.stringify(text)})`);
    expect(host.textContent).toBe(text);
  }
  const host = render('Text("the $n$th term and $x^2$.")');
  expect(host.textContent).not.toContain("$");
});

it("keeps a formula and code readable in static HTML, before their engines load", () => {
  const host = render(
    'Col([Text("Area is $x^2$ here"), Math("E = mc^2"), Code("const a = 1;", "js")])',
  );
  expect(host.textContent).toContain("Area is x^2 here");
  expect(host.textContent).toContain("E = mc^2");
  expect(host.textContent).toContain("const a = 1;");
});

it("recognises a braced TeX exponent concatenated into prose and preserves code", () => {
  const formula = JSON.stringify("e^{i\\pi}");
  const host = render('Text("Equivalently: " + ' + formula + ' + " = -1.")');
  // The server renders a source placeholder until KaTeX loads.
  expect(host.querySelector("code")?.textContent).toBe("e^{i\\pi}");
  expect(host.textContent).toBe("Equivalently: e^{i\\pi} = -1.");
  const literal = render("Text(" + JSON.stringify("`e^{i\\pi}` and x^{draft} and $2 to $5") + ")");
  expect(literal.querySelectorAll("code")).toHaveLength(1);
  expect(literal.textContent).toBe("e^{i\\pi} and x^{draft} and $2 to $5");
});
