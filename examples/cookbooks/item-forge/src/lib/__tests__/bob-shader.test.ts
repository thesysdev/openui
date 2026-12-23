import { describe, expect, it } from "vitest";
import { bobShaderPixels, boxProjectedUvs, readBobShader } from "../bob-shader";

describe("readBobShader", () => {
  it("reads Bob's material extras", () => {
    const info = readBobShader({
      bob_shader: "marble",
      bob_color: [0.8, 0.7, 0.6],
      bob_color2: [0.1, 0.05, 0.1],
      bob_scale: 2.5,
    });
    expect(info).toEqual({
      kind: "marble",
      color: [0.8, 0.7, 0.6],
      color2: [0.1, 0.05, 0.1],
      scale: 2.5,
    });
  });

  it("returns null for plain materials and unknown shader names", () => {
    expect(readBobShader(undefined)).toBeNull();
    expect(readBobShader({})).toBeNull();
    expect(readBobShader({ bob_shader: "custom-glsl" })).toBeNull();
  });

  it("falls back to neutral colors and scale 1", () => {
    expect(readBobShader({ bob_shader: "brick" })).toEqual({
      kind: "brick",
      color: [0.7, 0.7, 0.7],
      color2: [0.2, 0.2, 0.2],
      scale: 1,
    });
  });
});

describe("bobShaderPixels", () => {
  it("produces an opaque RGBA tiling texture of the requested size", () => {
    const pixels = bobShaderPixels(
      { kind: "wood", color: [0.5, 0.3, 0.1], color2: [0.1, 0.05, 0.02], scale: 2 },
      32,
    );
    expect(pixels).toHaveLength(32 * 32 * 4);
    for (let i = 3; i < pixels.length; i += 4) expect(pixels[i]).toBe(255);
    expect(new Set(pixels).size).toBeGreaterThan(4);
  });

  it("box-projects UVs from the dominant normal axis", () => {
    const positions = [
      1,
      2,
      3, // +x face picks (z, y)
      1,
      2,
      3, // +y face picks (x, z)
      1,
      2,
      3, // +z face picks (x, y)
    ];
    const normals = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    expect(Array.from(boxProjectedUvs(positions, normals))).toEqual([3, 2, 1, 3, 1, 2]);
  });

  it("renders a checker with two distinct colors", () => {
    const pixels = bobShaderPixels(
      { kind: "checker", color: [0, 0, 0], color2: [1, 1, 1], scale: 1 },
      8,
    );
    const colors = new Set<string>();
    for (let i = 0; i < pixels.length; i += 4) {
      colors.add(`${pixels[i]},${pixels[i + 1]},${pixels[i + 2]}`);
    }
    expect(colors).toEqual(new Set(["0,0,0", "255,255,255"]));
  });
});
