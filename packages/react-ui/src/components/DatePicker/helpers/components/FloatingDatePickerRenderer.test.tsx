import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DatePickerProvider } from "../context/DatePickerContext";
import { FloatingDatePickerRenderer } from "./FloatingDatePickerRenderer";

describe("FloatingDatePickerRenderer", () => {
  it("renders a keyboard-accessible button trigger with dialog aria attributes", () => {
    render(
      <DatePickerProvider mode="single">
        <FloatingDatePickerRenderer />
      </DatePickerProvider>,
    );

    const trigger = screen.getByRole("button");
    expect(trigger).toHaveAttribute("type", "button");
    expect(trigger).toHaveAttribute("aria-haspopup", "dialog");
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
  });
});
