/** Draws with Vue the way scripts/record-reference.mjs draws with React. */
import { Renderer, type Library } from "@openuidev/vue-lang";
import { createApp, createSSRApp, h, shallowReactive, type Component, type VNodeChild } from "vue";
import { loadKatex } from "../../common/components/Math/tex";
import { loadIcon } from "../../common/react-components/icons";
import { library } from "../../index";
import { readPage, settle as settleWindow, tagged } from "./page";
import { prepareWindow } from "./window";

export { isBuilt } from "./uses";

/** The recorder's clock, before anything reads the time. */
export const start = (clock: number) => prepareWindow(window as Window & typeof globalThis, clock);

export const settle = (quietTurns?: number) =>
  settleWindow(window as Window & typeof globalThis, quietTurns);

const open = new Set<() => void>();
/** Closes what a test left on the page. */
export const closeAll = () => [...open].forEach((close) => close());

export function mount(content: () => VNodeChild, { html }: { html?: string } = {}) {
  const host = document.body.appendChild(document.createElement("div"));
  if (html !== undefined) {
    host.innerHTML = html;
    // `readPage` reads the styles that were set, so set those that came as text.
    for (const element of host.querySelectorAll<HTMLElement>("[style]"))
      element.style.cssText = element.getAttribute("style")!;
  }
  const app = (html === undefined ? createApp : createSSRApp)({ render: content } as Component);
  /** Any warning is a mistake. */
  const warnings: string[] = [];
  app.config.warnHandler = (message) => void warnings.push(message);
  app.config.errorHandler = (error) => {
    throw error;
  };
  app.mount(host);
  const close = () => {
    open.delete(close);
    app.unmount();
    host.remove();
  };
  open.add(close);
  return { host, app, warnings, close };
}

/** Draws a program through OpenUI's Vue renderer. */
export function draw(source: string, options: { streaming?: boolean; library?: Library } = {}) {
  const events: unknown[] = [];
  const errors: string[] = [];
  const state = shallowReactive({ response: source, isStreaming: options.streaming ?? false });
  const view = mount(() =>
    h(Renderer, {
      ...state,
      library: options.library ?? library,
      onAction: (event: unknown) => events.push(tagged(event)),
      onStateUpdate: (values: unknown) => events.push({ state: tagged(values) }),
      onError: (list: { code: string }[]) =>
        errors.splice(0, errors.length, ...list.map((error) => error.code)),
    }),
  );
  return {
    ...view,
    events,
    errors,
    stream: (response: string, isStreaming: boolean) =>
      void Object.assign(state, { response, isStreaming }),
  };
}

/** Loads KaTeX and the icons `pages` show, as the recorder does before it draws. */
export async function preload(pages: string[]) {
  const names = new Set(
    pages.flatMap((page) => [...page.matchAll(/ lucide-([\w-]+)/g)].map((m) => m[1])),
  );
  await Promise.all([loadKatex(), ...[...names].map(loadIcon)]);
}

/** Takes over a program that a server drew. */
export const hydrate = (source: string, html: string) =>
  mount(() => h(Renderer, { response: source, library }), { html });

/** Draws many programs next to each other, which takes one wait rather than one for each. */
export async function drawAll(sources: string[], size = 60) {
  const drawn: { page: string; errors: string[]; warnings: string[] }[] = [];
  for (let i = 0; i < sources.length; i += size) {
    const views = sources.slice(i, i + size).map((source) => draw(source));
    await settle();
    for (const { host, errors, warnings, close } of views) {
      const page = readPage(host);
      const found = errors.slice();
      close();
      drawn.push({ page, errors: found, warnings });
    }
  }
  return drawn;
}
