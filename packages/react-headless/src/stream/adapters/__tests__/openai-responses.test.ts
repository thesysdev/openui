import { describe, expect, it, vi } from "vitest";
import { openAIResponsesAdapter } from "../openai-responses";

function makeSseResponse(events: unknown[]): Response {
  const body = events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("");
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(body));
      controller.close();
    },
  });
  return new Response(stream);
}

async function drain(iter: AsyncIterable<unknown>): Promise<unknown[]> {
  const events: unknown[] = [];
  for await (const event of iter) events.push(event);
  return events;
}

const usage = {
  input_tokens: 120,
  input_tokens_details: { cached_tokens: 100 },
  output_tokens: 30,
  output_tokens_details: { reasoning_tokens: 0 },
  total_tokens: 150,
};

describe("openAIResponsesAdapter onUsage", () => {
  it("calls onUsage with response.usage from response.completed", async () => {
    const onUsage = vi.fn();
    await drain(
      openAIResponsesAdapter({ onUsage }).parse(
        makeSseResponse([
          { type: "response.created", response: {} },
          { type: "response.completed", response: { usage } },
        ]),
      ),
    );
    expect(onUsage).toHaveBeenCalledTimes(1);
    expect(onUsage).toHaveBeenCalledWith(usage);
  });

  it("calls onUsage for an incomplete response", async () => {
    const onUsage = vi.fn();
    await drain(
      openAIResponsesAdapter({ onUsage }).parse(
        makeSseResponse([{ type: "response.incomplete", response: { usage } }]),
      ),
    );
    expect(onUsage).toHaveBeenCalledWith(usage);
  });

  it("does not call onUsage when the completed response has no usage", async () => {
    const onUsage = vi.fn();
    await drain(
      openAIResponsesAdapter({ onUsage }).parse(
        makeSseResponse([{ type: "response.completed", response: {} }]),
      ),
    );
    expect(onUsage).not.toHaveBeenCalled();
  });

  it("works without options", async () => {
    await expect(
      drain(
        openAIResponsesAdapter().parse(
          makeSseResponse([{ type: "response.completed", response: { usage } }]),
        ),
      ),
    ).resolves.toEqual([]);
  });
});
