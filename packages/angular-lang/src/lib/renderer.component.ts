import {
  ChangeDetectionStrategy,
  Component,
  computed,
  EventEmitter,
  inject,
  Input,
  Output,
  signal,
  untracked,
  type Type,
} from "@angular/core";
import type { LibraryActionEvent, OpenUIError, ParseResult } from "@openuidev/lang-core";
import type { ToolProviderInput } from "@openuidev/lang-core/runtime";
import { createOpenUiContext, type OpenUiContextValue } from "./context";
import type { Library } from "./library";
import { injectRendererRuntime } from "./renderer-runtime";
import {
  OPENUI_RENDERER,
  OpenUiRendererDefaultContent,
  type RendererSlotContext,
} from "./renderer-slots";
import { OPENUI_CONTEXT } from "./tokens";

const NO_ERRORS: never[] = [];

/**
 * Renders OpenUI Lang (react-lang Renderer). Without projected content it shows the default
 * content; project `openui-renderer-content` and the other slots to compose your own
 * (react-lang `Renderer.Root` + slots). Every callback is an output: one channel per event.
 */
@Component({
  selector: "openui-renderer",
  imports: [OpenUiRendererDefaultContent],
  template: `<ng-content><openui-renderer-default-content /></ng-content>`,
  styles: [":host { display: contents; }"],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    { provide: OPENUI_CONTEXT, useFactory: () => inject(OpenUiRendererComponent).context },
    { provide: OPENUI_RENDERER, useFactory: () => inject(OpenUiRendererComponent).slots },
  ],
})
export class OpenUiRendererComponent<L extends Library = Library> {
  private readonly responseIn = signal<string | null>(null);
  private readonly libraryIn = signal<L | null>(null);
  private readonly isStreamingIn = signal(false);
  private readonly initialStateIn = signal<Record<string, unknown> | undefined>(undefined);
  private readonly toolProviderIn = signal<ToolProviderInput>(null);
  private readonly queryLoaderIn = signal<Type<unknown> | null>(null);

  /** openui-lang code, or a stored message with protocol markers. */
  @Input() set response(value: string | null) {
    this.responseIn.set(value);
  }
  get response(): string | null {
    return this.responseIn();
  }

  /**
   * The component library. Build it once (module scope): a new library starts a new message, so
   * its state resets and its queries run again. Null (for example `lib$ | async` before it emits)
   * renders nothing.
   */
  @Input({ required: true }) set library(value: L | null) {
    this.libraryIn.set(value);
  }
  get library(): L | null {
    return this.libraryIn();
  }

  @Input() set isStreaming(value: boolean) {
    this.isStreamingIn.set(value);
  }
  get isStreaming(): boolean {
    return this.isStreamingIn();
  }

  /** `$`-prefixed keys are binding defaults; the rest is form state, restored as is. */
  @Input() set initialState(value: Record<string, unknown> | undefined) {
    this.initialStateIn.set(value);
  }
  get initialState(): Record<string, unknown> | undefined {
    return this.initialStateIn();
  }

  /** A function map `{ tool: async (args) => result }`, an MCP client, or null. */
  @Input() set toolProvider(value: ToolProviderInput) {
    this.toolProviderIn.set(value);
  }
  get toolProvider(): ToolProviderInput {
    return this.toolProviderIn();
  }

  /** Shown while queries load (default: a small spinner). */
  @Input() set queryLoader(value: Type<unknown> | null) {
    this.queryLoaderIn.set(value);
  }
  get queryLoader(): Type<unknown> | null {
    return this.queryLoaderIn();
  }

  /** Typed by the library's custom actions. */
  @Output() readonly action = new EventEmitter<LibraryActionEvent<L>>();
  @Output() readonly stateUpdate = new EventEmitter<Record<string, unknown>>();
  @Output() readonly parseResult = new EventEmitter<ParseResult | null>();
  /** The current errors (`[]` once they clear). Without a listener they go to console.error. */
  @Output() readonly error = new EventEmitter<OpenUIError[]>();

  private readonly message = injectRendererRuntime({
    // No library yet (`lib$ | async`): no runtime, nothing renders, as 0.4 did.
    library: this.libraryIn,
    response: this.responseIn,
    isStreaming: this.isStreamingIn,
    initialState: this.initialStateIn,
    toolProvider: this.toolProviderIn,
    callbacks: () => ({
      // The runtime builds plain ActionEvents; LibraryActionEvent<L> is the same shape, narrowed.
      onAction: (event) => this.action.emit(event as LibraryActionEvent<L>),
      onStateUpdate: (state) => this.stateUpdate.emit(state),
      onParseResult: (result) => this.parseResult.emit(result),
      onError: this.error.observed ? (errors) => this.error.emit(errors) : undefined,
    }),
  });

  /** What components inject (OPENUI_CONTEXT). */
  readonly context: OpenUiContextValue = createOpenUiContext(
    this.message,
    this.libraryIn.asReadonly(),
  );

  /** Retry the failed queries (stable, so the slot state keeps its identity). */
  private readonly retry = (): void => untracked(this.message.runtime)?.retry();
  /** Refresh every query (stable, as `retry`). */
  private readonly refresh = (): void => untracked(this.message.runtime)?.refresh();

  /** What the slots inject (OPENUI_RENDERER). */
  readonly slots: RendererSlotContext = {
    root: computed(() => this.message.tree()?.root ?? null),
    queryLoader: this.queryLoaderIn.asReadonly(),
    query: computed(
      () => {
        const tree = this.message.tree();
        const isLoading = tree?.isQueryLoading ?? false;
        const errors = tree?.queryErrors ?? NO_ERRORS;
        return {
          isLoading,
          errors,
          retry: this.retry,
          refresh: tree?.hasQueries ? this.refresh : undefined,
          isRetrying: errors.length > 0 && isLoading,
        };
      },
      {
        equal: (a, b) =>
          a.isLoading === b.isLoading && a.errors === b.errors && a.refresh === b.refresh,
      },
    ),
  };
}
