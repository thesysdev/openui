import { NgComponentOutlet, NgTemplateOutlet } from "@angular/common";
import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  ContentChild,
  Directive,
  inject,
  InjectionToken,
  Input,
  isDevMode,
  TemplateRef,
  ViewEncapsulation,
  type Signal,
  type Type,
} from "@angular/core";
import type { ElementNode, OpenUIError } from "@openuidev/lang-core";
import { assertInjectionContext } from "./assert-injection-context";
import { OpenUiRenderNodeComponent } from "./render-node.component";

/** Query state of the nearest Renderer (react-lang RendererQueryState). */
export interface RendererQueryState {
  /** Whether any query is waiting for generation or fetching data. */
  isLoading: boolean;
  errors: OpenUIError[];
  /** Runs the failed queries again. */
  retry: () => void;
  /** Runs every query again, unless one is still loading. Undefined without a Query. */
  refresh?: () => void;
  isRetrying: boolean;
}

/** What the Renderer shares with its slots. */
export interface RendererSlotContext {
  root: Signal<ElementNode | null>;
  query: Signal<RendererQueryState>;
  queryLoader: Signal<Type<unknown> | null>;
}

export const OPENUI_RENDERER = new InjectionToken<RendererSlotContext>("OPENUI_RENDERER");

/** Query loading, failures, retry and refresh of the nearest Renderer (react-lang useRendererQuery). */
export function injectRendererQuery(): Signal<RendererQueryState> {
  assertInjectionContext(injectRendererQuery);
  if (!isDevMode()) return inject(OPENUI_RENDERER).query;
  const renderer = inject(OPENUI_RENDERER, { optional: true });
  if (!renderer) {
    throw new Error(
      "[openui] injectRendererQuery() found no Renderer: call it in a component rendered by " +
        "<openui-renderer> or projected into it.",
    );
  }
  return renderer.query;
}

/**
 * Default query loader: a small spinner pinned to the top-right corner. Styled from the
 * component stylesheet, not a style attribute, so a Content Security Policy without
 * 'unsafe-inline' (Angular's styles take the app's ngCspNonce) does not hide it.
 */
@Component({
  selector: "div[openuiRendererSpinner]",
  template: "",
  host: { class: "openui-renderer-spinner", role: "status", "aria-label": "Loading data" },
  // Unscoped: the keyframes keep their global name
  encapsulation: ViewEncapsulation.None,
  styles: [
    ".openui-renderer-spinner { position: absolute; top: 8px; right: 8px; width: 16px; height: 16px; border: 2px solid #e5e7eb; border-top-color: #3b82f6; border-radius: 50%; animation: openui-spin 0.6s linear infinite; z-index: 10; }",
    "@keyframes openui-spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }",
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OpenUiRendererSpinner {}

/** The library's query loader, or the spinner. */
@Component({
  selector: "openui-renderer-loader",
  imports: [NgComponentOutlet, OpenUiRendererSpinner],
  template: `@if (renderer.queryLoader(); as loader) {
      <ng-container *ngComponentOutlet="loader" />
    } @else {
      <div openuiRendererSpinner></div>
    }`,
  styles: [":host { display: contents; }"],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OpenUiRendererLoader {
  protected readonly renderer = inject(OPENUI_RENDERER);
}

/**
 * Generated content, kept mounted while queries load; hidden while queries fail or while
 * `hideContent` is set (react-lang `Renderer.Content` `hidden`).
 */
@Component({
  selector: "openui-renderer-content",
  imports: [OpenUiRenderNodeComponent],
  template: `@if (renderer.root(); as root) {
    <div
      [attr.aria-busy]="renderer.query().isLoading"
      [hidden]="hideContent || renderer.query().errors.length > 0"
      class="openui-dims"
      [style.opacity]="renderer.query().isLoading ? 0.7 : 1"
    >
      <openui-render-node [value]="root" />
    </div>
  }`,
  styles: [":host { display: contents; }", ".openui-dims { transition: opacity 0.2s ease; }"],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OpenUiRendererContent {
  /** Hides the generated content while keeping it mounted (its state is kept). */
  @Input({ transform: booleanAttribute }) hideContent = false;
  protected readonly renderer = inject(OPENUI_RENDERER);
}

/** What the Renderer shows without projected content. */
@Component({
  selector: "openui-renderer-default-content",
  imports: [OpenUiRenderNodeComponent, OpenUiRendererLoader],
  template: `@if (renderer.root(); as root) {
    <div [attr.aria-busy]="renderer.query().isLoading" class="openui-busy">
      @if (renderer.query().isLoading) {
        <openui-renderer-loader />
      }
      <div class="openui-dims" [style.opacity]="renderer.query().isLoading ? 0.7 : 1">
        <openui-render-node [value]="root" />
      </div>
    </div>
  }`,
  styles: [
    ":host { display: contents; }",
    ".openui-busy { position: relative; }",
    ".openui-dims { transition: opacity 0.2s ease; }",
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OpenUiRendererDefaultContent {
  protected readonly renderer = inject(OPENUI_RENDERER);
}

/**
 * Marks a slot's `<ng-template openuiSlotContent>`: its content is created only while the slot
 * shows (Angular Material's `matTabContent`).
 */
@Directive({ selector: "ng-template[openuiSlotContent]" })
export class OpenUiSlotContent {
  readonly template = inject<TemplateRef<unknown>>(TemplateRef);
}

/**
 * Query loading feedback (projected content, or the loader), except while a failure shows.
 * Content inside an `<ng-template openuiSlotContent>` is created only while the slot shows.
 */
@Component({
  selector: "openui-renderer-query-loading",
  imports: [OpenUiRendererLoader, NgTemplateOutlet],
  template: `@if (renderer.query().isLoading && renderer.query().errors.length === 0) {
    @if (lazy) {
      <ng-container [ngTemplateOutlet]="lazy.template" />
    } @else {
      <ng-content><openui-renderer-loader /></ng-content>
    }
  }`,
  styles: [":host { display: contents; }"],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OpenUiRendererQueryLoading {
  @ContentChild(OpenUiSlotContent) protected lazy?: OpenUiSlotContent;
  protected readonly renderer = inject(OPENUI_RENDERER);
}

/**
 * Shows its projected content when queries fail. Content inside an
 * `<ng-template openuiSlotContent>` is created only while the slot shows.
 */
@Component({
  selector: "openui-renderer-query-error",
  imports: [NgTemplateOutlet],
  template: `@if (renderer.query().errors.length > 0) {
    @if (lazy) {
      <ng-container [ngTemplateOutlet]="lazy.template" />
    } @else {
      <ng-content />
    }
  }`,
  styles: [":host { display: contents; }"],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OpenUiRendererQueryError {
  @ContentChild(OpenUiSlotContent) protected lazy?: OpenUiSlotContent;
  protected readonly renderer = inject(OPENUI_RENDERER);
}

/** Retries failed queries; disabled while loading or when nothing failed. */
@Component({
  selector: "button[openuiRendererRetry]",
  template: "<ng-content />",
  host: {
    type: "button",
    "[disabled]": "disabled || query().isLoading || query().errors.length === 0",
    "(click)": "onClick($event)",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OpenUiRendererRetry {
  @Input({ transform: booleanAttribute }) disabled = false;
  protected readonly query = injectRendererQuery();

  // The host listener runs before the button's own (click) handler, so check defaultPrevented
  // once the click has reached every handler (react-lang runs the app's onClick first).
  protected onClick(event: Event): void {
    queueMicrotask(() => event.defaultPrevented || this.query().retry());
  }
}
