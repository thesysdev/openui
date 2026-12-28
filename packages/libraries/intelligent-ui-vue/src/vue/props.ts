import type { PropType } from "vue";

/**
 * A boolean, as the program wrote it. Vue is not told that it is one: it would make one that is left
 * out false, which is an answer, and an empty text true.
 */
export const optionalBoolean = null as unknown as PropType<boolean | null>;

/** A property that is text, or one of a few words. A program writes a skipped argument as null. */
export const text = <T extends string = string>() => String as unknown as PropType<T | null>;
