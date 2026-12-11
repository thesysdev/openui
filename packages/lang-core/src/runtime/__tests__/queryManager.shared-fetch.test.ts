import { describe, expect, it, vi } from "vitest";
import { createQueryManager, type QueryNode } from "../queryManager";

function node(statementId: string, page = 1): QueryNode {
  return {
    statementId,
    toolName: "get_page",
    args: { page },
    defaults: null,
    deps: null,
    complete: true,
  };
}

function deferred() {
  let resolve!: (value: unknown) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<unknown>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function settle() {
  for (let i = 0; i < 5; i++) await Promise.resolve();
}

describe("QueryManager shared fetch lifecycle", () => {
  it("does not report loading after disposal while a shared request is pending", async () => {
    const request = deferred();
    const callTool = vi.fn().mockReturnValue(request.promise);
    const qm = createQueryManager({ callTool });

    qm.evaluateQueries([node("q1"), node("q2")]);
    qm.dispose();
    expect(qm.isLoading("q1")).toBe(false);
    expect(qm.isLoading("q2")).toBe(false);
    expect(qm.isAnyLoading()).toBe(false);
    request.resolve({ page: 1 });
    await settle();
  });

  it("delivers a shared response after the initiating query is removed", async () => {
    const request = deferred();
    const refetch = deferred();
    const callTool = vi
      .fn()
      .mockReturnValueOnce(request.promise)
      .mockReturnValueOnce(refetch.promise);
    const qm = createQueryManager({ callTool });

    qm.evaluateQueries([node("q1"), node("q2")]);
    expect(callTool).toHaveBeenCalledTimes(1);
    qm.evaluateQueries([node("q2")]);
    expect(qm.isLoading("q2")).toBe(true);
    expect(qm.isAnyLoading()).toBe(true);
    request.resolve({ page: 1 });
    await settle();

    expect(qm.getResult("q2")).toEqual({ page: 1 });
    expect(qm.getSnapshot().q2).toEqual({ page: 1 });
    expect(qm.isAnyLoading()).toBe(false);
    expect(callTool).toHaveBeenCalledTimes(1);

    qm.invalidate(["q2"]);
    expect(qm.getSnapshot().__openui_refetching).toContain("q2");
    refetch.resolve({ page: 1, refreshed: true });
    await settle();
    qm.dispose();
  });

  it("keeps a shared response when the initiating query changes arguments", async () => {
    const oldRequest = deferred();
    const newRequest = deferred();
    const callTool = vi
      .fn()
      .mockReturnValueOnce(oldRequest.promise)
      .mockReturnValueOnce(newRequest.promise);
    const qm = createQueryManager({ callTool });

    qm.evaluateQueries([node("q1"), node("q2")]);
    qm.evaluateQueries([node("q1", 2), node("q2")]);
    oldRequest.resolve({ page: 1 });
    await settle();

    expect(qm.getResult("q2")).toEqual({ page: 1 });
    expect(qm.isLoading("q1")).toBe(true);
    newRequest.resolve({ page: 2 });
    await settle();
    expect(qm.getResult("q1")).toEqual({ page: 2 });
    expect(qm.getResult("q2")).toEqual({ page: 1 });
    expect(callTool).toHaveBeenCalledTimes(2);
    qm.dispose();
  });

  it("marks every shared consumer as fetched for subsequent refetches", async () => {
    const request = deferred();
    const callTool = vi
      .fn()
      .mockResolvedValueOnce({ page: 1 })
      .mockReturnValueOnce(request.promise);
    const qm = createQueryManager({ callTool });

    qm.evaluateQueries([node("q1"), node("q2")]);
    await settle();
    qm.evaluateQueries([node("q1", 2), node("q2", 2)]);
    request.resolve({ page: 2 });
    await settle();
    qm.invalidate(["q2"]);

    expect(qm.getSnapshot().__openui_refetching).toEqual(["q1", "q2"]);
    qm.dispose();
  });

  it("refetches once when a remaining consumer is invalidated during a shared request", async () => {
    const request = deferred();
    const refetch = deferred();
    const callTool = vi
      .fn()
      .mockReturnValueOnce(request.promise)
      .mockReturnValueOnce(refetch.promise);
    const qm = createQueryManager({ callTool });

    qm.evaluateQueries([node("q1"), node("q2")]);
    qm.invalidate(["q1", "q2"]);
    qm.evaluateQueries([node("q2")]);
    request.resolve({ page: 1 });
    await settle();

    expect(callTool).toHaveBeenCalledTimes(2);
    refetch.resolve({ page: 1, refreshed: true });
    await settle();
    expect(qm.getResult("q2")).toEqual({ page: 1, refreshed: true });
    expect(qm.isAnyLoading()).toBe(false);
    qm.dispose();
  });

  it("does not publish an evicted request into a new request with the same key", async () => {
    const oldRequest = deferred();
    const newRequest = deferred();
    const callTool = vi
      .fn()
      .mockReturnValueOnce(oldRequest.promise)
      .mockReturnValueOnce(newRequest.promise);
    const qm = createQueryManager({ callTool });

    qm.evaluateQueries([node("q1")]);
    qm.evaluateQueries([]);
    qm.evaluateQueries([node("q1")]);
    oldRequest.resolve({ stale: true });
    await settle();

    expect(qm.getResult("q1")).toBeNull();
    expect(qm.isLoading("q1")).toBe(true);
    newRequest.resolve({ fresh: true });
    await settle();
    expect(qm.getResult("q1")).toEqual({ fresh: true });
    expect(qm.isAnyLoading()).toBe(false);
    qm.dispose();
  });

  it("keeps a shared failure attached to the remaining consumer", async () => {
    const request = deferred();
    const callTool = vi.fn().mockReturnValue(request.promise);
    const qm = createQueryManager({ callTool });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      qm.evaluateQueries([node("q1"), node("q2")]);
      qm.evaluateQueries([node("q2")]);
      request.reject(new Error("backend unavailable"));
      await settle();

      expect(qm.getSnapshot().__openui_errors).toEqual([
        expect.objectContaining({ statementId: "q2", code: "tool-error" }),
      ]);
      expect(qm.isAnyLoading()).toBe(false);
    } finally {
      log.mockRestore();
      qm.dispose();
    }
  });

  it("ignores an evicted failure while a new request uses the same key", async () => {
    const oldRequest = deferred();
    const newRequest = deferred();
    const callTool = vi
      .fn()
      .mockReturnValueOnce(oldRequest.promise)
      .mockReturnValueOnce(newRequest.promise);
    const qm = createQueryManager({ callTool });

    qm.evaluateQueries([node("q1")]);
    qm.evaluateQueries([]);
    qm.evaluateQueries([node("q1")]);
    oldRequest.reject(new Error("stale failure"));
    await settle();

    expect(qm.getSnapshot().__openui_errors).toEqual([]);
    expect(qm.isLoading("q1")).toBe(true);
    newRequest.resolve({ fresh: true });
    await settle();
    expect(qm.getResult("q1")).toEqual({ fresh: true });
    qm.dispose();
  });
});
