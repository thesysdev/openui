import type { PropType } from "vue";

/** A boolean that stays undefined when it is left out. Vue would make it false, which is an answer. */
export const optionalBoolean = {
  type: Boolean as PropType<boolean | null>,
  default: undefined,
};

/** A property that is text, or one of a few words. A program writes a skipped argument as null. */
export const text = <T extends string = string>() => String as unknown as PropType<T | null>;
