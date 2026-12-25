// ---------------------------------------------------------------------------
// Mock text-to-image client — the seam this cookbook exists to demonstrate.
//
// In a real deployment this module's single exported function is where a real
// generator (DALL·E, SD-XL, Flux, an internal service…) is wired in: same
// request validation, same response shape, same error type. Everything else
// in the app — the OpenUI Lang tool spec, the renderer, the composition
// rules — is written against THIS contract, so the swap is one function body.
//
// What the mock models honestly:
//   - request validation with a typed client error (a 3-char prompt is not a
//     picture request, and a real API tells you so)
//   - a per-call request id, the way a real API answers with an artifact id
//   - a plausible generation hold (the heap the demo times with its
//     pending -> resolved swap; shrink nothing here or the demo lies)
//   - a deterministic artifact: one author-drawn placeholder for every valid
//     request, with an access description bound to the request that made it
//
// No `node:crypto` on purpose: the browser bundle shims it with
// crypto-browserify, which has no randomUUID (the first live demo run
// crashed on exactly that). crypto.randomUUID exists in every modern
// browser and Node 20+; the fallback keeps non-secure contexts (and older
// runtimes) working.
// ---------------------------------------------------------------------------

export class MockTextToImageError extends Error {
  constructor(message: string) {
    super(`mock text-to-image: ${message}`);
    this.name = "MockTextToImageError";
  }
}

/** A unique artifact id, without Node-only APIs. */
function artifactId(): string {
  const cryptoRef = globalThis.crypto;
  if (cryptoRef && typeof cryptoRef.randomUUID === "function") return cryptoRef.randomUUID();
  const bytes = new Uint8Array(16);
  cryptoRef?.getRandomValues?.(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** The client's response — what a real provider returns for one artifact. */
export interface GeneratedImage {
  /** Artifact id: unique per call, like a real API's image id. */
  id: string;
  /** Which generator ran. A real one names its model here. */
  model: string;
  /** The prompt that produced this artifact. */
  prompt: string;
  /** Absolute URL the program's Image() node renders. */
  url: string;
  /** Accessible description of the picture, for the alt text. */
  alt: string;
}

/** Minimum prompt length a real generator would accept. */
const MIN_PROMPT = 3;

/** Generation hold in ms — the observable pending state the demo shows. */
const GENERATION_MS = 2_500;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Generate one image for `prompt`.
 *
 * The raster is the mock's one canned piece (the committed placeholder in
 * public/); the CALL is real logic: validate, wait like a generator, answer
 * with a full artifact record. Swap this function's body for a real backend
 * and nothing downstream changes.
 */
export async function textToImage({ prompt }: { prompt: string }): Promise<GeneratedImage> {
  const trimmed = prompt.trim();
  if (trimmed.length < MIN_PROMPT) {
    throw new MockTextToImageError(
      `prompt is too short to illustrate (min ${MIN_PROMPT} characters)`,
    );
  }

  await sleep(GENERATION_MS);

  const origin =
    process.env.NEXT_PUBLIC_SITE_ORIGIN ??
    (typeof window !== "undefined" ? window.location.origin : "http://127.0.0.1:3000");
  return {
    id: artifactId(),
    model: "mock-text-to-image",
    prompt: trimmed,
    url: `${origin}/sheep-box.png`,
    alt: `A mock image standing in for a real generated one: a box standing in a green meadow where the requested picture would be. Drawn for: ${trimmed}.`,
  };
}
