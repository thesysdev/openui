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
  type DestroyableInjector,
  type OnChanges,
  type OnDestroy,
  type StaticProvider,
  type Type,
  type ViewRef,
} from "@angular/core";
import { isElementNode, type ElementNode } from "@openuidev/lang-core";
import { rendersSame } from "@openuidev/lang-core/runtime";
import type { OpenUiContextValue } from "./context";
import type { Library } from "./library";
import { OPENUI_CONTEXT, OPENUI_FORM_NAME } from "./tokens";

interface TextContext {
  $implicit: string;
}

/** A rendered value at one index path: a text view or a component. */
interface Entry {
  key: string;
  /** A text item's view. */
  text?: EmbeddedViewRef<TextContext>;
  type?: Type<object>;
  /** The context its component was created with: another context needs a new instance. */
  context?: OpenUiContextValue;
  /** The element to render. */
  node?: ElementNode;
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
  revision?: unknown;
}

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

/** The component registered under a name. */
function componentOf(library: Library | null | undefined, name: string): Type<object> | undefined {
  return library?.components[name]?.component;
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Renders a value (element, array, primitive) like react-lang's renderDeep + RenderNode: keyed by
 * statement id (else index path) as in 0.4; an unchanged element is skipped (rendersSame); every element re-renders when state,
 * query results or streaming change; and each element has its own error boundary that shows the
 * last good element afresh and retries on the next change (PORTING.md, the boundary rule).
 */
@Component({
  selector: "openui-render-node",
  template: `<ng-container #slot /><ng-template #text let-value>{{ value }}</ng-template>`,
  styles: [":host { display: contents; }"],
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
  private formNameBound = false;
  private entries: Entry[] = [];
  /** While ngOnChanges places the entries: the container index of the entry being placed. */
  private placing: number | null = null;

  constructor() {
    // React re-renders every element on a context change; here every entry not yet rendered
    // with this revision is checked again inside its boundary, and failed ones retry.
    effect(() => {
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
    const plan: Planned[] = [];
    for (const { key, item } of flatten(this.value)) {
      const old = previous.get(key);
      if (typeof item === "string") {
        plan.push({ key, item, reuse: old?.text ? old : undefined });
        continue;
      }
      const type = componentOf(library, item.typeName);
      if (!type || !ctx) continue;
      const reuse =
        old?.type === type && old.node?.typeName === item.typeName && old.context === ctx
          ? old
          : undefined;
      plan.push({ key, item, type, reuse });
    }
    // Remove first, so kept views never move past removed ones (moving loses focus)
    const reused = new Set(plan.map((p) => p.reuse));
    for (const entry of this.entries) if (!reused.has(entry)) this.destroy(entry);

    const next: Entry[] = [];
    this.entries = next;
    // The views placed so far: each entry is placed right after them, with no scan per entry
    let placed = 0;
    for (const { key, item, type, reuse } of plan) {
      this.placing = placed;
      let entry: Entry;
      if (typeof item === "string") {
        entry = reuse ?? { key };
        next.push(entry);
        this.renderText(entry, item);
      } else {
        entry = reuse ?? { key, type, context: ctx!, revision };
        next.push(entry);
        if (!reuse) {
          entry.node = item;
          this.render(entry, ctx!);
        } else if (!rendersSame(entry.node, item)) {
          // A new element at a kept position: skipped when it renders the same (React.memo)
          entry.node = item;
          entry.revision = revision;
          this.render(entry, ctx!);
        }
      }
      if (this.place(entry)) placed++;
    }
    this.placing = null;
  }

  ngOnDestroy(): void {
    this.entries.forEach((entry) => this.destroy(entry));
    this.entries = [];
  }

  private renderText(entry: Entry, text: string): void {
    if (!entry.text) {
      entry.text = this.slot.createEmbeddedView(
        this.textTemplate,
        { $implicit: text },
        this.indexOf(entry),
      );
      entry.text.detectChanges();
    } else if (entry.text.context.$implicit !== text) {
      entry.text.context.$implicit = text;
      entry.text.detectChanges();
    }
  }

  /** The context changed: render every entry not yet rendered with `revision` again. */
  private refresh(ctx: OpenUiContextValue, revision: unknown): void {
    for (const entry of this.entries) {
      if (!entry.type || entry.revision === revision) continue;
      entry.revision = revision;
      this.render(entry, ctx);
    }
  }

  /**
   * Render `entry.node` inside the element's error boundary (react-lang ElementErrorBoundary):
   * a healthy instance takes its inputs; an entry with no instance gets one in place (which
   * hydration can claim); the fallback of a failing element is replaced by a probe instance
   * only once the probe renders, so the fallback stays mounted
   * while retries fail (one remount per failure episode). When a healthy instance throws, it is
   * destroyed and a fresh one renders the last good element in its place, or nothing if that
   * throws too.
   */
  private render(entry: Entry, ctx: OpenUiContextValue): void {
    try {
      if (entry.ref && !entry.failing) {
        this.setInputs(entry.ref, entry.type!, ctx, entry.node!);
        entry.ref.changeDetectorRef.detectChanges();
      } else {
        this.create(entry, ctx, entry.node!);
      }
    } catch (error) {
      if (entry.ref && !entry.failing) this.fallBack(entry, ctx);
      entry.failing = true;
      this.report(entry, error);
      return;
    }
    entry.failing = false;
    entry.lastGood = entry.node;
    entry.context?.clearError?.(entry);
  }

  /** Destroy the failed instance, then show the last good element afresh (or nothing). */
  private fallBack(entry: Entry, ctx: OpenUiContextValue): void {
    this.destroy(entry);
    try {
      this.create(entry, ctx, entry.lastGood!);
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
   * give it no box, so the two paths produce the same DOM.
   */
  private create(entry: Entry, ctx: OpenUiContextValue, node: ElementNode): void {
    const providers: StaticProvider[] = [];
    if (this.context) providers.push({ provide: OPENUI_CONTEXT, useValue: this.context });
    if (this.formNameBound) {
      providers.push({ provide: OPENUI_FORM_NAME, useValue: this.formNameInput.asReadonly() });
    }
    const injector = providers.length
      ? Injector.create({ providers, parent: this.injector })
      : undefined;
    const inPlace = !entry.ref;
    let ref: ComponentRef<object> | undefined;
    try {
      ref = inPlace
        ? this.slot.createComponent(entry.type!, {
            index: this.indexOf(entry),
            injector: injector ?? this.injector,
            environmentInjector: this.environmentInjector,
          })
        : createComponent(entry.type!, {
            environmentInjector: this.environmentInjector,
            elementInjector: injector ?? this.injector,
          });
      (ref.location.nativeElement as HTMLElement).style.display = "contents";
      this.setInputs(ref, entry.type!, ctx, node);
      ref.changeDetectorRef.detectChanges();
    } catch (error) {
      this.dispose(ref, injector);
      throw error;
    }
    if (!inPlace) {
      const index = this.indexOf(entry);
      this.destroy(entry);
      this.slot.insert(ref.hostView, index);
    }
    Object.assign(entry, { ref, injector, context: ctx });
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

  private report(entry: Entry, error: unknown): void {
    const name = entry.node!.typeName;
    entry.context?.reportError?.(
      {
        source: "runtime",
        code: "render-error",
        component: name,
        message: `Component ${name} render failed: ${message(error)}`,
      },
      entry,
    );
  }

  private viewOf(entry: Entry): ViewRef | undefined {
    return entry.text ?? entry.ref?.hostView;
  }

  /** Where `entry` belongs in the container: after the views of the entries before it. */
  private slotIndex(entry: Entry): number {
    // In ngOnChanges the entry being placed is the last one, after `placing` views
    if (this.placing !== null && entry === this.entries[this.entries.length - 1]) {
      return this.placing;
    }
    let index = 0;
    for (const other of this.entries) {
      if (other === entry) break;
      if (this.viewOf(other)) index++;
    }
    return index;
  }

  /** The container index of `entry`: its view's index, or where it belongs. */
  private indexOf(entry: Entry): number {
    const view = this.viewOf(entry);
    return view ? this.slot.indexOf(view) : this.slotIndex(entry);
  }

  /**
   * Keep the container in entry order (kept views only move if something went out of order).
   * Returns whether the entry has a view in the container.
   */
  private place(entry: Entry): boolean {
    const view = this.viewOf(entry);
    if (!view) return false;
    const index = this.slotIndex(entry);
    if (this.slot.get(index) !== view) this.slot.move(view, index);
    return true;
  }

  /**
   * Destroy the entry's view. A teardown that throws goes to Angular's ErrorHandler, so it never
   * stops the teardown of other entries or the reconciliation (nor masks a render error).
   */
  private destroy(entry: Entry): void {
    const { ref, injector, text } = entry;
    entry.ref = undefined;
    entry.injector = undefined;
    entry.text = undefined;
    text?.destroy();
    entry.context?.clearError?.(entry);
    this.dispose(ref, injector);
  }

  private dispose(ref?: ComponentRef<object>, injector?: DestroyableInjector): void {
    try {
      ref?.destroy();
    } catch (error) {
      this.errorHandler.handleError(error);
    }
    injector?.destroy();
  }
}
