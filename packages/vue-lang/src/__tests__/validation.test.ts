import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { defineComponent, h, nextTick } from "vue";
import { createFormValidation, provideFormValidation, useFormValidation } from "../index.js";

// ─── createFormValidation ───────────────────────────────────────────────────

describe("createFormValidation", () => {
  it("re-renders a field that reads getFieldError when its error changes (as react-lang)", async () => {
    const validation = createFormValidation();
    const Field = defineComponent({
      setup() {
        const form = useFormValidation()!;
        return () => h("p", form.getFieldError("email") ?? "ok");
      },
    });
    const wrapper = mount(
      defineComponent({
        setup() {
          provideFormValidation(validation);
          return () => h(Field);
        },
      }),
    );
    expect(wrapper.text()).toBe("ok");

    validation.validateField("email", "", [{ type: "required" }]);
    await nextTick();
    expect(wrapper.text()).toBe("This field is required");

    validation.clearFieldError("email");
    await nextTick();
    expect(wrapper.text()).toBe("ok");

    validation.registerField("email", [{ type: "required" }], () => "");
    validation.validateForm();
    await nextTick();
    expect(wrapper.text()).toBe("This field is required");
  });
});
