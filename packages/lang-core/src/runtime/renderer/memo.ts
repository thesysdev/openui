/** Memo plumbing with React `useMemo` semantics: dependencies compare with Object.is. */

type Deps = readonly unknown[];

function sameDeps(a: Deps | null, b: Deps): boolean {
  if (!a || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) return false;
  return true;
}

/** One memo slot: `compute` runs again only when a dependency changed. */
export function slot<T>() {
  let deps: Deps | null = null;
  let value: T;
  return (next: Deps, compute: () => T): T => {
    if (sameDeps(deps, next)) return value;
    value = compute();
    deps = next;
    return value;
  };
}

/**
 * One commit step: runs `run` when its key changed. Unlike `slot`, it holds no value and records
 * the key before running, so a step that throws is not retried with the same key.
 */
export function step() {
  let key: Deps | null = null;
  return (next: Deps, run: () => void): void => {
    if (sameDeps(key, next)) return;
    key = next;
    run();
  };
}
