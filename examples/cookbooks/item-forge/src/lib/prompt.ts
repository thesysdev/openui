import { additionalRules, examples as defaultExamples } from "@openuidev/intelligent-ui-library";
import { generateSystemPrompt } from "@openuidev/lang-core";
import spec from "../generated/spec.json";

const { promptOptions, ...library } = spec;

const forgeRules = [
  "forge_item is a function tool executed by the application server, not an OpenUI Query or Mutation expression. When the user asks to forge, build, make, or change a 3D prop, call forge_item with a short name and a complete, standalone Bob-Pipe script.",
  'Bob-Pipe is Z-up, metres, degrees; shapes are centred on the origin unless z0= is given; primitives box(sx,sy,sz), cyl(r,h,axis), sphere(r), icosphere(r,subdiv), cone(r0,r1,h), torus(R,r), extrude2d, revolve, tube; operations add(b,at=), cut(b,at=), intersect, mirror, array, radial, bevel, fillet, shell, scale, move, rot, align; materials mat("preset") or mat(color=(r,g,b), metallic=, roughness=, transmission=, ior=, emissive=(r,g,b), emission=, subsurface=); a script has one statement per line, e.g. crystal = icosphere(0.35) | scale(1,1,1.8) | mat("neon"). Pitfalls: cyl(1,2) spans z -1..1 and its axis is a keyword, axis="x"|"y"|"z" (a positional third argument is taken for segs); bevel(all, 0.02) and fillet(all, 0.02) take the edges first and the width second; add() keeps the first part\'s material, so leave differently coloured parts separate instead of unioning them, or give the union one material; a cutter must pass right through or it leaves a skin; solids touching only along an edge are not watertight, so overlap them.',
  "For glowing, crystal, gem, magic, glass, or water props, use the material's optical fields: transmission=0.4..0.9 with low roughness and ior= (about 1.45 for crystal, 1.33 for water) for see-through translucency, emissive=(r,g,b) with emission=0.5..3 for a glow, and subsurface= for milky translucency. A glowing teal crystal looks like mat(color=(0.06,0.95,0.82), roughness=0.05, transmission=0.65, ior=1.45, emissive=(0.04,0.95,0.75), emission=1.6).",
  'Give surfaces a procedural shader instead of a flat colour when a material pattern helps the prop: mat(..., shader="checker|noise|marble|wood|gradient|brick|voronoi|wave|stripes", color2=(r,g,b), scale=pattern size). Examples: chest planks mat(color=(0.55,0.36,0.2), shader="wood", color2=(0.3,0.18,0.08), scale=2, plank=0.25, wear=0.4); iron bands mat("steel", roughness=0.45, wear=0.6); stone mat(color=(0.4,0.4,0.42), shader="noise", color2=(0.2,0.2,0.22), scale=3, bump=0.5, dirt=0.6); porcelain or marble mat(color=(0.93,0.91,0.86), shader="marble", color2=(0.25,0.22,0.3), scale=2.5, roughness=0.22, clearcoat=0.4); fruit or gems mat(color=(0.95,0.3,0.15), shader="gradient", color2=(0.6,0.1,0.5), roughness=0.3, sheen=0.5). Also available: bump=, wear=, dirt=, clearcoat=, sheen=, aniso=, round=.',
  'Shape detail comes from geometry and deformers, not textures alone: icosphere(r, 1 or 2) for rounded forms, subsurf(1) for smooth organic shapes, bevel(edges, w) or fillet(edges, w) for rounded edges, deform(twist|bend|taper, axis=z, angle=deg) or deform(taper, factor=0.5) for curved or tapered forms, and repeating details with array(), radial(), or inst(). Shaders use no UV maps in the GLB, so they are previewed in Bob\'s PNG and mirrored approximately in the 3D viewer; keep the silhouette right with geometry.',
  "After forge_item returns, read parts, warnings, and report. If there is an error, a warning, watertight is false, pieces is more than 1, or faces is 0, fix the script and call forge_item again (at most 3 attempts in one turn). Never repeat an identical script.",
  'When the item succeeds, the item card appears automatically with the PNG and stats. Reply with OpenUI Lang rooted at Col: a Title with the item name and one or two Text lines that explain the prop and its stats (faces, watertight, volume in cubic metres). Do not repeat the image URL or download links. Offer a follow-up change with Button("...", @ToAssistant("..."), "outline").',
  "If forge_item fails because Bob is unreachable, say so in one Text with warning color; do not invent an item or stats. Do not generate Query or Mutation.",
];

const forgeExample =
  'root = Col([Title("Mana Crystal"), Text("A faceted crystal 1.26 m tall: 80 faces, one closed watertight piece, volume 0.2824 m³."), Button("Add a brass base", @ToAssistant("Add a brass base to the mana crystal"), "outline")])';

export function forgePrompt(): string {
  return generateSystemPrompt({
    library,
    promptOptions: {
      ...promptOptions,
      additionalRules: [...additionalRules, ...forgeRules],
      examples: [...defaultExamples, forgeExample],
    },
  });
}
