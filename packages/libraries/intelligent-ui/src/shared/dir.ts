import { isValidElement, type ReactNode } from "react";

const plain = (node: ReactNode): string =>
  typeof node === "string" || typeof node === "number"
    ? String(node)
    : Array.isArray(node)
      ? node.map(plain).join("")
      : isValidElement<{ children?: ReactNode }>(node)
        ? plain(node.props.children)
        : "";

/** "auto" for text with a letter; an amount or a year keeps the page's direction. */
export const autoDir = (node: ReactNode) => (/\p{L}/u.test(plain(node)) ? "auto" : undefined);
