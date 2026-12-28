import { clsx } from "clsx";
import { labelStyles } from "../../common/components/Label/label.styles";
import { baseLabel } from "../../common/react-components";

/** A double click on a label must not select its text, unless it is on a control inside. */
const keepSelection = (event: MouseEvent) => {
  if ((event.target as Element).closest("button, input, select, textarea")) return;
  if (!event.defaultPrevented && event.detail > 1) event.preventDefault();
};

/** Field or group label. */
export const label = (text: string) => (
  <label
    class={clsx(
      baseLabel.labelStyles.root,
      baseLabel.names.root,
      labelStyles.root,
      "openui-intelligent-label",
    )}
    onMousedown={keepSelection}
  >
    {text}
  </label>
);
