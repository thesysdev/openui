import { describe, expect, it } from "vitest";
import { createFormValidation } from "../lib/index.js";

describe("createFormValidation", () => {
  it("errors read from a destructured result follow validateField", () => {
    const { errors, validateField, clearFieldError } = createFormValidation();
    validateField("a", "", [{ type: "required" }]);
    expect(errors["a"]).toBeTruthy();
    clearFieldError("a");
    expect(errors["a"]).toBeUndefined();
  });
});
