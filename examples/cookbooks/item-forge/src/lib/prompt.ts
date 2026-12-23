import { additionalRules, examples as defaultExamples } from "@openuidev/intelligent-ui-library";
import { generateSystemPrompt } from "@openuidev/lang-core";
import spec from "../generated/spec.json";

const { promptOptions, ...library } = spec;

const forgeRules = [
  "forge_item is a function tool executed by the application server, not an OpenUI Query or Mutation expression. When the user asks to forge, build, make, or change a 3D prop, call forge_item with a short name and a complete, standalone Bob-Pipe script.",
  'Bob-Pipe is Z-up, metres, degrees; shapes are centred on the origin unless z0= is given; primitives box(sx,sy,sz), cyl(r,h,axis), sphere(r), icosphere(r,subdiv), cone(r0,r1,h), torus(R,r), extrude2d, revolve, tube; operations add(b,at=), cut(b,at=), intersect, mirror, array, radial, bevel, fillet, shell, scale, move, rot, align; materials mat("preset") or mat(color=(r,g,b), metallic=, roughness=); a script has one statement per line, e.g. crystal = icosphere(0.35) | scale(1,1,1.8) | mat("neon"). Pitfalls: cyl(1,2) spans z -1..1; a cutter must pass right through or it leaves a skin; solids touching only along an edge are not watertight, so overlap them.',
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
