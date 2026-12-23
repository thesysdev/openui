import { nextTick } from "vue";

/**
 * The `input` listener of a field whose value the program holds. Vue's `change` waits until the
 * field is left, and Vue leaves what was typed on screen when the program refuses or changes it, so
 * the shown value is written back once the page has updated.
 */
export const onEdit =
  (edit: (value: string) => void, shown: () => string | number) => async (event: Event) => {
    const field = event.target as HTMLInputElement | HTMLTextAreaElement;
    edit(field.value);
    await nextTick();
    const value = String(shown());
    if (field.value !== value) field.value = value;
  };
