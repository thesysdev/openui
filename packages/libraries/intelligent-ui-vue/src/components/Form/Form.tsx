import { clsx } from "clsx";
import type { VNodeChild } from "vue";
import { formStyles, names } from "../../common/components/Form/form.styles";

/**
 * Lays fields out freely, like a Col. It is a div with role="form", not a <form>: a select menu adds
 * a hidden native <select> inside a real one, which can empty the field's value.
 */
export const form = (onKeydown: (event: KeyboardEvent) => void, children: VNodeChild) => (
  <div role="form" class={clsx(formStyles.root, names.root)} onKeydown={onKeydown}>
    {children}
  </div>
);
