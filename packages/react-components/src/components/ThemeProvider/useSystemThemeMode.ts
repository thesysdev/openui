"use client";

import { useSyncExternalStore } from "react";
import { safeMatchMedia } from "../../utils/browserApis";
import type { ThemeMode } from "./types";

const mediaQuery = "(prefers-color-scheme: dark)";

const getSnapshot = (): ThemeMode => (safeMatchMedia(mediaQuery)?.matches ? "dark" : "light");

const getServerSnapshot = (): ThemeMode => "light";

const subscribe = (onStoreChange: () => void): (() => void) => {
  const query = safeMatchMedia(mediaQuery);
  if (!query) return () => {};

  query.addEventListener("change", onStoreChange);
  return () => query.removeEventListener("change", onStoreChange);
};

export function useSystemThemeMode(): ThemeMode {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
