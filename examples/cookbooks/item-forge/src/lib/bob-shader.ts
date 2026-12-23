// Bob exports procedural shaders (marble, wood, brick, ...) as GLB material
// extras instead of baked textures: bob_shader, bob_color, bob_color2, bob_scale.
// The three.js viewer approximates them with a generated tiling texture so the
// 3D panel looks close to Bob's rendered PNG. Bob's preview remains exact.

export const BOB_SHADER_KINDS = [
  "checker",
  "noise",
  "marble",
  "wood",
  "gradient",
  "brick",
  "voronoi",
  "wave",
  "stripes",
  "ripple",
  "alpine",
  "windows",
] as const;

export type BobShaderKind = (typeof BOB_SHADER_KINDS)[number];

export interface BobShaderInfo {
  kind: BobShaderKind;
  color: [number, number, number];
  color2: [number, number, number];
  scale: number;
}

function isKind(value: unknown): value is BobShaderKind {
  return typeof value === "string" && (BOB_SHADER_KINDS as readonly string[]).includes(value);
}

function asColor(value: unknown): [number, number, number] | null {
  if (!Array.isArray(value) || value.length < 3) return null;
  const [r, g, b] = value;
  if (![r, g, b].every((c) => typeof c === "number" && Number.isFinite(c))) return null;
  return [r, g, b];
}

/**
 * Reads the Bob shader description attached to a GLTF material's userData
 * (`extras`). Returns null when the material carries no recognized shader.
 */
export function readBobShader(userData: unknown): BobShaderInfo | null {
  if (!userData || typeof userData !== "object") return null;
  const data = userData as Record<string, unknown>;
  if (!isKind(data.bob_shader)) return null;
  const color = asColor(data.bob_color) ?? [0.7, 0.7, 0.7];
  const color2 = asColor(data.bob_color2) ?? [0.2, 0.2, 0.2];
  const rawScale = data.bob_scale;
  const scale =
    typeof rawScale === "number" && Number.isFinite(rawScale) && rawScale > 0 ? rawScale : 1;
  return { kind: data.bob_shader, color, color2, scale };
}

function linearToSrgb(c: number): number {
  const clamped = Math.min(1, Math.max(0, c));
  return clamped <= 0.0031308 ? clamped * 12.92 : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
}

function srgbBytes(rgb: [number, number, number]): [number, number, number] {
  return [
    Math.round(linearToSrgb(rgb[0]) * 255),
    Math.round(linearToSrgb(rgb[1]) * 255),
    Math.round(linearToSrgb(rgb[2]) * 255),
  ];
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * Math.min(1, Math.max(0, t));
}

function hash(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

function valueNoise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = smooth(x - xi);
  const yf = smooth(y - yi);
  const a = hash(xi, yi);
  const b = hash(xi + 1, yi);
  const c = hash(xi, yi + 1);
  const d = hash(xi + 1, yi + 1);
  return mix(mix(a, b, xf), mix(c, d, xf), yf);
}

function fbm(x: number, y: number): number {
  return (
    valueNoise(x, y) * 0.6 +
    valueNoise(x * 2.03, y * 2.03) * 0.25 +
    valueNoise(x * 4.07, y * 4.07) * 0.15
  );
}

function halfAxis(s: number): number {
  const v = s + 0.5;
  return (v % 1) * 2 - 1;
}

function distance(a: number, b: number): number {
  return Math.sqrt(a * a + b * b);
}

/**
 * Box-projects metre-space vertex positions to UVs using the dominant axis of
 * each vertex normal. Bob's GLBs carry no UV attributes, so without this a
 * shader texture collapses to a single texel. The coordinates stay in metres;
 * the texture's repeat takes the shader `scale` into pattern repeats per metre.
 */
export function boxProjectedUvs(
  positions: ArrayLike<number>,
  normals: ArrayLike<number>,
): Float32Array {
  const count = Math.floor(positions.length / 3);
  const uvs = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const x = positions[i * 3];
    const y = positions[i * 3 + 1];
    const z = positions[i * 3 + 2];
    const nx = Math.abs(normals[i * 3] ?? 0);
    const ny = Math.abs(normals[i * 3 + 1] ?? 0);
    const nz = Math.abs(normals[i * 3 + 2] ?? 0);
    let u: number;
    let v: number;
    if (nx >= ny && nx >= nz) {
      u = z;
      v = y;
    } else if (ny >= nx && ny >= nz) {
      u = x;
      v = z;
    } else {
      u = x;
      v = y;
    }
    uvs[i * 2] = u;
    uvs[i * 2 + 1] = v;
  }
  return uvs;
}

/**
 * Generates an RGBA tiling texture (size x size) for a Bob shader.
 * Pixels are sRGB bytes, row 0 at the bottom so it uploads directly as a
 * three.js DataTexture.
 */
export function bobShaderPixels(info: BobShaderInfo, size = 128): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  const c1 = srgbBytes(info.color);
  const c2 = srgbBytes(info.color2);

  for (let py = 0; py < size; py++) {
    const v = py / size;
    for (let px = 0; px < size; px++) {
      const u = px / size;
      let t = 0;

      switch (info.kind) {
        case "checker": {
          t = ((Math.floor(u * 2) + Math.floor(v * 2)) % 2) === 0 ? 0 : 1;
          break;
        }
        case "stripes": {
          t = Math.floor(v * 6) % 2;
          break;
        }
        case "gradient": {
          t = smooth(v);
          break;
        }
        case "brick": {
          const rows = 6;
          const row = Math.floor(v * rows);
          const fu = (u * 3 + (row % 2) * 0.5) % 1;
          const fv = (v * rows) % 1;
          const mortar = fu < 0.06 || fu > 0.94 || fv < 0.12;
          t = mortar ? 1 : 0.15 * hash(row, Math.floor(u * 3 + (row % 2) * 0.5));
          break;
        }
        case "wood": {
          const warp = valueNoise(u * 2, v * 6) * 1.5;
          const grain = 0.5 + 0.5 * Math.sin((v * 14 + warp * 2) * Math.PI);
          const seam = (u * 2) % 1 < 0.03 ? 1 : 0;
          t = Math.max(seam, Math.pow(grain, 3) * 0.9);
          break;
        }
        case "marble": {
          const n = fbm(u * 3, v * 3);
          const vein = 0.5 + 0.5 * Math.sin((u * 2 + v * 1.2 + n * 1.8) * Math.PI * 2);
          t = Math.pow(1 - Math.abs(vein), 6);
          break;
        }
        case "wave": {
          const n = valueNoise(u * 3, v * 3) * 0.4;
          t = 0.5 + 0.5 * Math.sin((v * 5 + n) * Math.PI * 2);
          break;
        }
        case "ripple": {
          const n = valueNoise(u * 4, v * 4);
          t = 0.5 + 0.5 * Math.sin((v * 12 + u * 3 + n * 2) * Math.PI);
          break;
        }
        case "voronoi": {
          const gx = u * 4;
          const gy = v * 4;
          const cx = Math.floor(gx);
          const cy = Math.floor(gy);
          let d1 = 9;
          let d2 = 9;
          for (let oy = -1; oy <= 1; oy++) {
            for (let ox = -1; ox <= 1; ox++) {
              const ix = cx + ox;
              const iy = cy + oy;
              const jx = ix + hash(ix, iy);
              const jy = iy + hash(ix + 17, iy + 31);
              const d = distance(gx - jx, gy - jy);
              if (d < d1) {
                d2 = d1;
                d1 = d;
              } else if (d < d2) {
                d2 = d;
              }
            }
          }
          t = Math.min(1, (d2 - d1) * 3.5);
          break;
        }
        case "alpine": {
          t = smooth(v);
          break;
        }
        case "windows": {
          const lit = hash(Math.floor(u * 6), Math.floor(v * 8)) > 0.55 ? 1 : 0.1;
          const frame = (u * 6) % 1 < 0.12 || (v * 8) % 1 < 0.12;
          t = frame ? 0 : lit;
          break;
        }
        case "noise":
        default: {
          t = fbm(u * 4 + halfAxis(u) * 0.01, v * 4);
          break;
        }
      }

      const k = 1 - t;
      const i = (py * size + px) * 4;
      out[i] = Math.round(c1[0] * k + c2[0] * t);
      out[i + 1] = Math.round(c1[1] * k + c2[1] * t);
      out[i + 2] = Math.round(c1[2] * k + c2[2] * t);
      out[i + 3] = 255;
    }
  }
  return out;
}
