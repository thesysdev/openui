import { nextTick, onBeforeUnmount, onBeforeUpdate, onUpdated } from "vue";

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

/**
 * The `blur` listener of a field, for when a user leaves it. A browser also says "blur" for a field
 * that is taken off the page while it has the focus: when an error comes or goes around it, say.
 */
export function onLeave(leave: () => void) {
  let drawing = false;
  const start = () => {
    drawing = true;
  };
  onBeforeUpdate(start);
  onUpdated(() => {
    drawing = false;
  });
  onBeforeUnmount(start);
  return () => {
    if (!drawing) leave();
  };
}
