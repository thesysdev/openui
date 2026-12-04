import { TestBed } from "@angular/core/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setDefaultValue, type OpenUiContextValue } from "./context";
import { OPENUI_CONTEXT } from "./tokens";

// The deprecated 0.4 helper: same rule and arguments as 0.4.
describe("setDefaultValue (deprecated)", () => {
  afterEach(() => TestBed.resetTestingModule());

  const options = {
    formName: "contact",
    componentType: "Input",
    name: "email",
    existingValue: undefined,
    defaultValue: "hello@example.com",
  };

  it("persists a default value when no existing value is present and streaming has finished", () => {
    const setFieldValue = vi.fn();
    setDefaultValue({ ...options, isStreaming: false }, { setFieldValue });
    expect(setFieldValue).toHaveBeenCalledWith(
      "contact",
      "Input",
      "email",
      "hello@example.com",
      false,
    );
  });

  it("does not overwrite an existing value or run during streaming", () => {
    const setFieldValue = vi.fn();
    setDefaultValue(
      { ...options, existingValue: "already-set@example.com", isStreaming: false },
      { setFieldValue },
    );
    setDefaultValue({ ...options, isStreaming: true }, { setFieldValue });
    expect(setFieldValue).not.toHaveBeenCalled();
  });

  it("passes shouldTriggerSaveCallback on", () => {
    const setFieldValue = vi.fn();
    setDefaultValue({ ...options, shouldTriggerSaveCallback: true }, { setFieldValue });
    expect(setFieldValue).toHaveBeenCalledWith(
      "contact",
      "Input",
      "email",
      "hello@example.com",
      true,
    );
  });

  it("writes through the injected context without one", () => {
    const setFieldValue = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: OPENUI_CONTEXT, useValue: { setFieldValue } as unknown as OpenUiContextValue },
      ],
    });
    TestBed.runInInjectionContext(() => setDefaultValue(options));
    expect(setFieldValue).toHaveBeenCalledWith(
      "contact",
      "Input",
      "email",
      "hello@example.com",
      false,
    );
  });
});
