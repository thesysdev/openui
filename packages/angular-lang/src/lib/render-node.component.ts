import {
  ChangeDetectionStrategy,
  Component,
  ComponentRef,
  createComponent,
  effect,
  EmbeddedViewRef,
  EnvironmentInjector,
  ErrorHandler,
  inject,
  Injector,
  Input,
  reflectComponentType,
  signal,
  TemplateRef,
  untracked,
  ViewChild,
  ViewContainerRef,
  ViewEncapsulation,
  type DestroyableInjector,
  type OnChanges,
  type OnDestroy,
  type StaticProvider,
  type Type,
  type ViewRef,
} from "@angular/core";
import { isElementNode, type ElementNode } from "@openuidev/lang-core";
import { rendersSame } from "@openuidev/lang-core/runtime";
import { deferredDefaults, type OpenUiContextValue } from "./context";
import type { Library } from "./library";
import { FORM_NAME_FROM_LIVE, OPENUI_CONTEXT, OPENUI_LIVE_FORM_NAME } from "./tokens";

interface TextContext {
  $implicit: string;
}

/** A rendered text item at one index path. */
interface TextEntry {
  kind: "text";
  key: string;
  /** Its view; undefined once destroyed. */
  view?: EmbeddedViewRef<TextContext>;
}

/** A rendered element at one index path: its component and error boundary state. */
interface ElementEntry {
  kind: "element";
  key: string;
  type: Type<object>;
  /** The element to render. */
  node: ElementNode;
  /**
   * The last element that rendered: what the live instance shows. When it is not `node`, the
   * element is failing and the instance is the fallback (React's lastValidChildren).
   */
  lastGood?: ElementNode;
  /** The live instance; undefined while nothing renders (no view in the container). */
  ref?: ComponentRef<object>;
  injector?: DestroyableInjector;
  /** The last render threw: `ref` (if any) is the fallback, and retries go to a probe instance. */
  failing?: boolean;
  /** The context revision it last rendered (or failed) with: refresh skips it until it changes. */
  revision: unknown;
}

type Entry = TextEntry | ElementEntry;

type Item = string | ElementNode;

interface Planned {
  key: string;
  item: Item;
  type?: Type<object>;
  reuse?: Entry;
}

/**
 * Flatten a value into rendered items, keyed as in 0.4: an element with a statement id by that id
 * and its occurrence (so a statement inserted above it keeps its instance), anything else by its
 * index path.
 */
function flatten(value: unknown): { key: string; item: Item }[] {
  const out: { key: string; item: Item }[] = [];
  const occurrences = new Map<string, number>();
  const visit = (v: unknown, path: string): void => {
    if (Array.isArray(v)) v.forEach((child, i) => visit(child, `${path}/${i}`));
    else if (isElementNode(v)) {
      let key = `position:${path}`;
      if (v.statementId !== undefined) {
        const occurrence = occurrences.get(v.statementId) ?? 0;
        occurrences.set(v.statementId, occurrence + 1);
        key = JSON.stringify(["statement", v.statementId, occurrence]);
      }
      out.push({ key, item: v });
    } else if (typeof v === "string" || typeof v === "number" || typeof v === "boolean")
      out.push({ key: `position:${path}`, item: String(v) });
  };
  visit(value, "");
  return out;
}

const declaredInputs = new WeakMap<Type<object>, Set<string>>();

/** The input names a component declares, so the renderer sets only those. */
function inputsOf(type: Type<object>): Set<string> {
  let inputs = declaredInputs.get(type);
  if (!inputs) {
    inputs = new Set(reflectComponentType(type)?.inputs.map((input) => input.templateName));
    declaredInputs.set(type, inputs);
  }
  return inputs;
}

/**
 * Renders a value (element, array, primitive) like react-lang's renderDeep + RenderNode: keyed by
 * statement id (else index path) as in 0.4; an unchanged element is skipped (rendersSame); every element re-renders when state,
 * query results or streaming change; and each element has its own error boundary that shows the
 * last good element afresh and retries on the next change.
 */
@Component({
  selector: "openui-render-node",
  template: `<ng-container #slot /><ng-template #text let-value>{{ value }}</ng-template>`,
  // Global (no encapsulation) so it reaches the component hosts it creates. `:where` gives the
  // hosts' rule no specificity: a component's own `:host { display: ... }` wins over it.
  styles: ["openui-render-node, :where([openui-node]) { display: contents; }"],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OpenUiRenderNodeComponent implements OnChanges, OnDestroy {
  @Input() value: unknown = null;
  /** Defaults to the Renderer's library. */
  @Input() library: Library | null = null;
  /** Defaults to the injected Renderer context. */
  @Input() set context(value: OpenUiContextValue | null) {
    this.contextInput.set(value);
  }
  get context(): OpenUiContextValue | null {
    return this.contextInput();
  }
  /**
   * The form name for the rendered components (`injectFormName()`), as 0.4's `[formName]`. A
   * Form component built with `provideOpenUiForm()` does not need it.
   */
  @Input() set formName(value: string | undefined) {
    this.formNameBound = true;
    this.formNameInput.set(value);
  }
  get formName(): string | undefined {
    return this.formNameInput();
  }

  @ViewChild("slot", { read: ViewContainerRef, static: true })
  private readonly slot!: ViewContainerRef;
  @ViewChild("text", { static: true })
  private readonly textTemplate!: TemplateRef<TextContext>;

  private readonly errorHandler = inject(ErrorHandler);
  private readonly environmentInjector = inject(EnvironmentInjector);
  private readonly injector = inject(Injector);
  private readonly injectedContext = inject(OPENUI_CONTEXT, { optional: true });
  private readonly contextInput = signal<OpenUiContextValue | null>(null);
  private readonly formNameInput = signal<string | undefined>(undefined);
  /** An entry is failing: only then do context changes render entries again (a retry). */
  private readonly followsRevision = signal(false);
  private formNameBound = false;
  private entries: Entry[] = [];
  /**
   * The context and library the entries were rendered with: another context needs new instances,
   * and a new library starts a new message, so new instances too.
   */
  private renderedContext: OpenUiContextValue | null = null;
  private renderedLibrary: Library | null | undefined;

  constructor() {
    // A failing entry retries when the context changes. Healthy entries follow the store through
    // their inputs and signals, so the revision is read only while an entry is failing: reading
    // it in every RenderNode would do work per element on every store write, and typing would
    // slow down as the reply grows.
    effect(() => {
      if (!this.followsRevision()) return;
      const ctx = this.contextInput() ?? this.injectedContext;
      const revision = ctx?.revision();
      if (ctx) untracked(() => this.refresh(ctx, revision));
    });
  }

  ngOnChanges(): void {
    const ctx = this.context ?? this.injectedContext;
    const library = this.library ?? ctx?.library;
    const revision = untracked(() => ctx?.revision());
    const previous = new Map(this.entries.map((entry) => [entry.key, entry]));
    const sameSource = ctx === this.renderedContext && library === this.renderedLibrary;
    const plan: Planned[] = [];
    for (const { key, item } of flatten(this.value)) {
      const old = previous.get(key);
      if (typeof item === "string") {
        plan.push({ key, item, reuse: old?.kind === "text" && old.view ? old : undefined });
        continue;
      }
      const type = library?.components[item.typeName]?.component;
      if (!type || !ctx) continue;
      const reuse =
        sameSource &&
        old?.kind === "element" &&
        old.type === type &&
        old.node.typeName === item.typeName
          ? old
          : undefined;
      plan.push({ key, item, type, reuse });
    }
    // Remove first, so kept views never move past removed ones (moving loses focus)
    const reused = new Set(plan.map((p) => p.reuse));
    for (const entry of this.entries) if (!reused.has(entry)) this.destroy(entry);
    this.renderedContext = ctx;
    this.renderedLibrary = library;

    const next: Entry[] = [];
    this.entries = next;
    // The views placed so far: each entry is placed right after them, with no scan per entry
    let placed = 0;
    for (const { key, item, type, reuse } of plan) {
      let entry: Entry;
      if (typeof item === "string") {
        const text: TextEntry = reuse?.kind === "text" ? reuse : { kind: "text", key };
        next.push(text);
        this.renderText(text, item, placed);
        entry = text;
      } else if (reuse?.kind !== "element") {
        const element: ElementEntry = { kind: "element", key, type: type!, node: item, revision };
        next.push(element);
        this.render(element, ctx!, placed);
        entry = element;
      } else {
        const element = reuse;
        next.push(element);
        if (element.failing || !rendersSame(element.node, item)) {
          // A new element at a kept position: skipped when it renders the same (React.memo),
          // unless it is failing: a new response is a chance to retry it
          element.node = item;
          element.revision = revision;
          this.render(element, ctx!, placed);
        }
        entry = element;
      }
      if (this.place(entry, placed)) placed++;
    }
    this.updateFollowsRevision();
  }

  ngOnDestroy(): void {
    this.entries.forEach((entry) => this.destroy(entry));
    this.entries = [];
  }

  /** `index`: where a new view goes in the container. */
  private renderText(entry: TextEntry, text: string, index: number): void {
    if (!entry.view) {
      entry.view = this.slot.createEmbeddedView(this.textTemplate, { $implicit: text }, index);
      entry.view.detectChanges();
    } else if (entry.view.context.$implicit !== text) {
      entry.view.context.$implicit = text;
      entry.view.detectChanges();
    }
  }

  /** The context changed: retry every failing entry not yet rendered with `revision`. */
  private refresh(ctx: OpenUiContextValue, revision: unknown): void {
    for (const entry of this.entries) {
      if (entry.kind === "text" || !entry.failing || entry.revision === revision) continue;
      entry.revision = revision;
      this.render(entry, ctx);
    }
    this.updateFollowsRevision();
  }

  private updateFollowsRevision(): void {
    this.followsRevision.set(
      this.entries.some((entry) => entry.kind === "element" && !!entry.failing),
    );
  }

  /**
   * Render `entry.node` inside the element's error boundary (react-lang ElementErrorBoundary):
   * a healthy instance takes its inputs; an entry with no instance gets one in place (which
   * hydration can claim); the fallback of a failing element is replaced by a probe instance
   * only once the probe renders, so the fallback stays mounted
   * while retries fail (one remount per failure episode). When a healthy instance throws, it is
   * destroyed and a fresh one renders the last good element in its place, or nothing if that
   * throws too.
   *
   * `index` (from ngOnChanges, which places entries in order): where a new instance goes in the
   * container. Without it, the entry's place is counted.
   */
  private render(entry: ElementEntry, ctx: OpenUiContextValue, index?: number): void {
    const healthy = !!entry.ref && !entry.failing;
    try {
      if (healthy) {
        const ref = entry.ref!;
        this.setInputs(ref, entry.type, ctx, entry.node);
        this.detectChanges(ref, ctx);
      } else {
        this.create(entry, ctx, entry.node, index);
      }
    } catch (error) {
      if (healthy) this.fallBack(entry, ctx, index);
      entry.failing = true;
      this.renderedContext!.setRenderError?.(entry, { component: entry.node.typeName, error });
      return;
    }
    entry.failing = false;
    entry.lastGood = entry.node;
    this.renderedContext!.setRenderError?.(entry, null);
  }

  /** Destroy the failed instance, then show the last good element afresh (or nothing). */
  private fallBack(entry: ElementEntry, ctx: OpenUiContextValue, index?: number): void {
    this.destroy(entry);
    try {
      this.create(entry, ctx, entry.lastGood!, index);
    } catch {
      // The last good element throws now too: nothing shows until a render succeeds
    }
  }

  /**
   * Create an instance rendering `node`. With no live instance (a first render, or nothing
   * showing) it is created in place in the container, so SSR hydration can claim the server's
   * view; when it throws, it is destroyed and the error is rethrown.
   *
   * Otherwise the probe: an instance rendering `node` is created outside the container and
   * rendered. On success it takes the entry's place in the container (replacing the fallback);
   * when it throws, the probe is destroyed, the current instance stays, and the error is rethrown.
   *
   * Both make the host element from the component's selector (`ng-component` without one) and
   * mark it `openui-node` (no box unless the component's `:host` sets a display), so the two
   * paths produce the same DOM.
   */
  private create(
    entry: ElementEntry,
    ctx: OpenUiContextValue,
    node: ElementNode,
    index?: number,
  ): void {
    const providers: StaticProvider[] = [];
    if (this.context) providers.push({ provide: OPENUI_CONTEXT, useValue: this.context });
    if (this.formNameBound) {
      providers.push(
        {
          provide: OPENUI_LIVE_FORM_NAME,
          useValue: { name: this.formNameInput.asReadonly(), issued: new Set() },
        },
        FORM_NAME_FROM_LIVE,
      );
    }
    const injector = providers.length
      ? Injector.create({ providers, parent: this.injector })
      : undefined;
    const inPlace = !entry.ref;
    let ref: ComponentRef<object> | undefined;
    try {
      ref = inPlace
        ? this.slot.createComponent(entry.type, {
            index: index ?? this.slotIndex(entry),
            injector: injector ?? this.injector,
            environmentInjector: this.environmentInjector,
          })
        : createComponent(entry.type, {
            environmentInjector: this.environmentInjector,
            elementInjector: injector ?? this.injector,
          });
      (ref.location.nativeElement as HTMLElement).setAttribute("openui-node", "");
      this.setInputs(ref, entry.type, ctx, node);
      this.detectChanges(ref, ctx);
    } catch (error) {
      this.dispose(ref, injector);
      throw error;
    }
    if (!inPlace) {
      const at = this.slot.indexOf(entry.ref!.hostView);
      this.destroy(entry);
      this.slot.insert(ref.hostView, at);
    }
    Object.assign(entry, { ref, injector });
  }

  /**
   * Render the instance. A deprecated setDefaultValue call its ngOnChanges makes while streaming
   * is held for this instance, and dropped if it is destroyed before streaming ends.
   */
  private detectChanges(ref: ComponentRef<object>, ctx: OpenUiContextValue): void {
    const defaults = deferredDefaults(ctx);
    if (defaults) defaults.renderAs(ref, () => ref.changeDetectorRef.detectChanges());
    else ref.changeDetectorRef.detectChanges();
  }

  private setInputs(
    ref: ComponentRef<object>,
    type: Type<object>,
    ctx: OpenUiContextValue,
    node: ElementNode,
  ): void {
    const inputs = inputsOf(type);
    if (inputs.has("props")) ref.setInput("props", node.props);
    if (inputs.has("renderNode")) ref.setInput("renderNode", ctx.renderNode);
    if (inputs.has("statementId")) ref.setInput("statementId", node.statementId);
  }

  private viewOf(entry: Entry): ViewRef | undefined {
    return entry.kind === "text" ? entry.view : entry.ref?.hostView;
  }

  /** Where `entry` belongs in the container: after the views of the entries before it. */
  private slotIndex(entry: Entry): number {
    let index = 0;
    for (const other of this.entries) {
      if (other === entry) break;
      if (this.viewOf(other)) index++;
    }
    return index;
  }

  /**
   * Keep the container in entry order (kept views only move if something went out of order):
   * `index` is where ngOnChanges places it. Returns whether the entry has a view in the container.
   */
  private place(entry: Entry, index: number): boolean {
    const view = this.viewOf(entry);
    if (!view) return false;
    if (this.slot.get(index) !== view) this.slot.move(view, index);
    return true;
  }

  /**
   * Destroy the entry's view. A teardown that throws goes to Angular's ErrorHandler, so it never
   * stops the teardown of other entries or the reconciliation (nor masks a render error).
   */
  private destroy(entry: Entry): void {
    if (entry.kind === "text") {
      const { view } = entry;
      entry.view = undefined;
      view?.destroy();
      return;
    }
    const { ref, injector } = entry;
    entry.ref = undefined;
    entry.injector = undefined;
    this.renderedContext!.setRenderError?.(entry, null);
    this.dispose(ref, injector);
  }

  private dispose(ref?: ComponentRef<object>, injector?: DestroyableInjector): void {
    if (ref && this.renderedContext) deferredDefaults(this.renderedContext)?.drop(ref);
    try {
      ref?.destroy();
    } catch (error) {
      this.errorHandler.handleError(error);
    }
    injector?.destroy();
  }
}
