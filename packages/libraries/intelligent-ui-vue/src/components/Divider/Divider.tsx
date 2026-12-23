import { clsx } from "clsx";
import { baseSeparator } from "../../common/react-components";

/** A thin horizontal rule between blocks. */
export const divider = () => (
  <div
    data-orientation="horizontal"
    role="separator"
    class={clsx(baseSeparator.separatorStyles.root, baseSeparator.names.root)}
  />
);
