import { loadModels } from "./models/models-data";

/* The Gateway page's proof numbers, from the same list the models page
   shows, refreshed hourly with it. Aliases ("~openai/gpt-sol-latest") and
   Gateway's free copies ("-free") are other names for a model already
   counted, so they are left out. Counts round down to the ten, so the page
   never claims a model it lost since the last refresh. Null when the list
   can't be reached; the page then says "hundreds". */
export type ModelStats = {
  models: string;
  labs: string;
  /* One model's list price per million tokens, for the no-markup card. */
  price: { name: string; id: string; input: string; output: string } | null;
};

const floorTen = (n: number) => `${Math.floor(n / 10) * 10}+`;
const PRICE_MODEL = "anthropic/claude-sonnet-5.5";
const perMillion = (perToken?: string) => {
  const n = Number(perToken) * 1e6;
  return Number.isFinite(n) && n > 0 ? `$${n % 1 ? n.toFixed(2) : n}` : null;
};

export async function modelStats(): Promise<ModelStats | null> {
  const list = await loadModels();
  if (!list) return null;
  const ids = list.map((m) => m.id).filter((id) => !id.startsWith("~") && !id.endsWith("-free"));
  if (ids.length < 10) return null;
  const labs = new Set(ids.map((id) => id.split("/")[0]));

  const m = list.find((x) => x.id === PRICE_MODEL);
  const input = perMillion(m?.pricing.prompt);
  const output = perMillion(m?.pricing.completion);
  const price =
    m && input && output
      ? { name: m.name.replace(/^[^:]+:\s*/, ""), id: m.id, input, output }
      : null;

  return { models: floorTen(ids.length), labs: floorTen(labs.size), price };
}
