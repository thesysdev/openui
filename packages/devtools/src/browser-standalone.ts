/**
 * Entry point for dist/devtools.standalone.js: the browser build with its own React, for hosts
 * that have none (Vue, Svelte, Angular). Fetched at runtime by `mountOpenUIDevtoolsStandalone`.
 * No react-lang, so Debug is hidden; Inspect works as in React apps.
 */
import * as React from "react";
import * as ReactDOM from "react-dom";
import * as ReactDOMClient from "react-dom/client";
import { mountOpenUIDevtools } from "./browser";
import type { OpenUIDevtoolsWidgetProps } from "./types";

/** @internal Mounts the widget with the bundled React; call the returned function to unmount. */
export function mountOpenUIDevtoolsStandalone(props?: OpenUIDevtoolsWidgetProps): () => void {
  return mountOpenUIDevtools({ React, ReactDOM, ReactDOMClient, props });
}
