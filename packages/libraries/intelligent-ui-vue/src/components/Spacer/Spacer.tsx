import { clsx } from "clsx";
import { names, spacerStyles } from "../../common/components/Spacer/spacer.styles";

/** Fills the free space in a Row. */
export const spacer = () => <div class={clsx(spacerStyles.root, names.root)} aria-hidden="true" />;
