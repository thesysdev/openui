// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseEvalReport } from "./lib/bob";
import { forgeItem, type ForgeResult } from "./lib/forge-item";
import { createMockBob } from "./lib/testing/mock-bob";
import { forgeArtifactRenderer } from "./forge-artifact";
import { ForgeImage } from "./components/forge-image";
import { ForgeViewer } from "./components/forge-viewer";

const fixturesDir = join(dirname(fileURLToPath(import.meta.url)), "lib", "__fixtures__");
const fixture = (name: string) => readFileSync(join(fixturesDir, `${name}.txt`), "utf8");

const controls = {
  isActive: false,
  isStreaming: false,
  open: () => {},
  close: () => {},
  toggle: () => {},
};

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function render(node: ReactNode): void {
  act(() => {
    root.render(node);
  });
}

const okBob = createMockBob();

async function okResult(): Promise<ForgeResult> {
  return forgeItem(okBob, { name: "Mana Crystal", script: "crystal = icosphere(0.35)" });
}

function parse(response: unknown, isStreaming = false) {
  return forgeArtifactRenderer.parser({ args: "{}", response }, { isStreaming });
}

function parseStored(result: ForgeResult) {
  return forgeArtifactRenderer.parser(
    { args: undefined, response: JSON.stringify(result) },
    { isStreaming: false },
  );
}

describe("forgeArtifactRenderer.parser", () => {
  it("returns null while streaming or before the response lands", () => {
    expect(parse(null, true)).toBeNull();
    expect(parse(null, false)).toBeNull();
  });

  it("parses a complete JSON response string", async () => {
    const result = await okResult();

    const parsed = parse(JSON.stringify(result));

    expect(parsed).not.toBeNull();
    expect(parsed!.props).toEqual(result);
    expect(parsed!.props.id).toBe(result.id);
    expect(parsed!.meta).toEqual({
      id: `forge:${result.id}`,
      version: 1,
      heading: "Mana Crystal",
    });
  });

  it("parses the storage path with args undefined", async () => {
    const result = await okResult();

    const parsed = parseStored(result);

    expect(parsed).not.toBeNull();
    expect(parsed!.props).toEqual(result);
    expect(parsed!.meta).toEqual({
      id: `forge:${result.id}`,
      version: 1,
      heading: "Mana Crystal",
    });
  });

  it("parses an error result with meta null", async () => {
    const bob = createMockBob({
      eval: async () => parseEvalReport(fixture("eval-error")),
    });
    const result = await forgeItem(bob, { name: "Bad", script: "nope()" });
    expect(result.error).toContain("unknown function 'nope'");

    const parsed = parse(JSON.stringify(result));

    expect(parsed).not.toBeNull();
    expect(parsed!.props.error).toContain("unknown function 'nope'");
    expect(parsed!.meta).toBeNull();
  });

  it("returns null for invalid responses", () => {
    expect(parse("not json")).toBeNull();
    expect(parse(null)).toBeNull();
    expect(parse(123)).toBeNull();
  });
});

describe("forgeArtifactRenderer.preview", () => {
  it("shows the PNG, item name, stats, and solid state", async () => {
    const result = await okResult();

    render(
      forgeArtifactRenderer.preview(
        forgeArtifactRenderer.parser({ args: "{}", response: result }, { isStreaming: false })!
          .props,
        controls,
      ) as ReactNode,
    );

    const html = container.innerHTML;
    expect(container.querySelector("img")?.getAttribute("src")).toBe(
      `/api/forge/${result.id}/model.png`,
    );
    expect(container.querySelector("img")?.getAttribute("alt")).toBe("Mana Crystal");
    expect(html).toContain("Mana Crystal");
    expect(html).toContain("80 faces");
    expect(html).toContain("solid");
    expect(html).toContain("1 part");
  });

  it("shows needs work for a multi-piece part", async () => {
    const bob = createMockBob({
      eval: async () => parseEvalReport(fixture("eval-pieces")),
    });
    const result = await forgeItem(bob, { name: "Pieces", script: "a()" });

    render(forgeArtifactRenderer.preview(result, controls));

    expect(container.textContent).toContain("needs work");
  });

  it("shows needs work and the warning text for a warning result", async () => {
    const bob = createMockBob({
      eval: async () => parseEvalReport(fixture("eval-warning")),
    });
    const result = await forgeItem(bob, { name: "Empty", script: "a()" });

    render(forgeArtifactRenderer.preview(result, controls));

    expect(container.textContent).toContain("needs work");
    expect(container.textContent).toContain(
      'part "a" is empty: its cut or intersect left nothing',
    );
  });

  it("renders an error card with no image", async () => {
    const bob = createMockBob({
      eval: async () => parseEvalReport(fixture("eval-error")),
    });
    const result = await forgeItem(bob, { name: "Bad", script: "nope()" });

    render(forgeArtifactRenderer.preview(result, controls));

    expect(container.textContent).toContain("unknown function 'nope'");
    expect(container.textContent).toContain("Try again");
    expect(container.querySelector("img")).toBeNull();
    expect(container.innerHTML).not.toContain("<img");
  });
});

describe("forgeArtifactRenderer.actual", () => {
  it("shows the 3D viewer, part table, and download links", async () => {
    const result = await okResult();

    await act(async () => {
      root.render(forgeArtifactRenderer.actual(result, controls));
    });

    const links = [...container.querySelectorAll("a")];
    const glb = links.find((a) => a.getAttribute("href") === result.glbUrl);
    const stl = links.find((a) => a.getAttribute("href") === result.stlUrl);
    expect(glb?.textContent).toContain("GLB");
    expect(stl?.textContent).toContain("STL");
    expect(glb?.hasAttribute("download")).toBe(true);
    expect(stl?.hasAttribute("download")).toBe(true);

    const table = container.querySelector("table");
    expect(table).not.toBeNull();
    const headers = [...table!.querySelectorAll("th")].map((th) => th.textContent);
    expect(headers).toEqual([
      "Part",
      "Faces",
      "Watertight",
      "Pieces",
      "Genus",
      "Volume",
      "Bbox",
    ]);
    const row = [...table!.querySelectorAll("tbody tr")].find((tr) =>
      tr.textContent?.includes("crystal"),
    );
    expect(row).toBeDefined();
    const cells = [...row!.querySelectorAll("td")].map((td) => td.textContent);
    expect(cells[0]).toBe("crystal");
    expect(cells[1]).toBe("80");
    expect(cells[2]).toBe("ok");
  });

  it("falls back to the PNG when WebGL is unavailable", async () => {
    const result = await okResult();

    await act(async () => {
      root.render(forgeArtifactRenderer.actual(result, controls));
    });

    expect(container.querySelector("canvas")).toBeNull();
    expect(container.querySelector("img")?.getAttribute("src")).toBe(result.pngUrl);
  });
});

describe("ForgeImage", () => {
  it("replaces a broken image with a status message", () => {
    render(<ForgeImage src="/api/forge/missing/model.png" alt="Mana Crystal" />);
    const img = container.querySelector("img");
    expect(img).not.toBeNull();

    act(() => {
      img!.dispatchEvent(new Event("error"));
    });

    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toContain("Model image no longer available");
  });
});

describe("ForgeViewer", () => {
  it("falls back to the PNG when WebGL is unavailable", async () => {
    const id = "00000000-0000-4000-8000-000000000000";
    const fallbackUrl = `/api/forge/${id}/model.png`;

    await act(async () => {
      root.render(
        <ForgeViewer
          url={`/api/forge/${id}/model.glb`}
          fallbackUrl={fallbackUrl}
          name="Mana Crystal"
        />,
      );
    });
    await act(async () => {});

    const img = container.querySelector("img");
    expect(img).not.toBeNull();
    expect(img!.getAttribute("src")).toBe(fallbackUrl);
    expect(container.querySelector("canvas")).toBeNull();
  });
});
