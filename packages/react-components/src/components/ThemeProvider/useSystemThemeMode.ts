"use client";

import { useSyncExternalStore } from "react";
import type { ThemeMode } from "./types";

const mediaQuery = "(prefers-color-scheme: dark)";

const getMediaQuery = (): MediaQueryList | null =>
  typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia(mediaQuery)
    : null;

const getSnapshot = (): ThemeMode => (getMediaQuery()?.matches ? "dark" : "light");

const getServerSnapshot = (): ThemeMode => "light";

const subscribe = (onStoreChange: () => void): (() => void) => {
  const query = getMediaQuery();
  if (!query) return () => {};
  query.addEventListener?.("change", onStoreChange);
  return () => query.removeEventListener?.("change", onStoreChange);
};

export function useSystemThemeMode(): ThemeMode {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
