import { ChangeDetectionStrategy, Component } from "@angular/core";
import { NgIcon, provideIcons } from "@ng-icons/core";
import { lucideSquarePen } from "@ng-icons/lucide";
import { type ActionEvent, parseMessage, Renderer } from "@openuidev/angular-lang";
import { HlmAlertImports } from "@spartan-ng/helm/alert";
import { HlmBubbleImports } from "@spartan-ng/helm/bubble";
import { HlmButton } from "@spartan-ng/helm/button";
import { HlmMessageImports } from "@spartan-ng/helm/message";
import { HlmMessageScrollerImports } from "@spartan-ng/helm/message-scroller";
import { HlmSpinner } from "@spartan-ng/helm/spinner";
import { injectChat } from "@tanstack/ai-angular";
import { library } from "./openui/library";
import { runChatAction } from "./shell/actions";
import { Composer } from "./shell/composer";
import { fetcher, textOf } from "./shell/stream";

const STARTERS = [
  {
    displayText: "Startup dashboard",
    prompt:
      "Build a startup analytics dashboard with key metric stats, a monthly revenue bar chart, a user growth line chart, a key metrics table, and follow-ups.",
  },
  {
    displayText: "Market watch",
    prompt:
      "Fetch stock prices for AAPL, NVDA, GOOGL, and TSLA. Show a market overview with a comparison table, a callout for the biggest mover, and a bar chart comparing all four. Add follow-ups.",
  },
  {
    displayText: "Event RSVP",
    prompt:
      "Create an event RSVP form for a tech summit with an info callout, and a form with inputs for name and email, a select for ticket tier, and a textarea for dietary needs. Add follow-ups.",
  },
  { displayText: "Weather in Tokyo", prompt: "What is the weather in Tokyo right now?" },
];

@Component({
  selector: "app-root",
  imports: [
    Composer,
    HlmAlertImports,
    HlmBubbleImports,
    HlmButton,
    HlmMessageImports,
    HlmMessageScrollerImports,
    HlmSpinner,
    NgIcon,
    Renderer,
  ],
  providers: [provideIcons({ lucideSquarePen })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: "flex h-dvh flex-col" },
  template: `
    <header class="flex items-center gap-2 border-b px-4 py-2">
      <h1 class="flex flex-1 items-center gap-2 font-semibold">
        <img src="favicon.svg" alt="" class="h-5" />OpenUI + Angular
      </h1>
      <button hlmBtn variant="ghost" size="icon" aria-label="New chat" (click)="chat.clear()">
        <ng-icon name="lucideSquarePen" />
      </button>
    </header>

    <div class="flex min-h-0 flex-1 flex-col" [class.justify-center]="!chat.messages().length">
      @if (!chat.messages().length) {
        <!-- Welcome: conversation starters above the composer -->
        <main class="mx-auto flex max-w-3xl flex-wrap justify-center gap-2 px-4">
          @for (starter of starters; track starter.displayText) {
            <button hlmBtn variant="outline" size="sm" (click)="chat.sendMessage(starter.prompt)">
              {{ starter.displayText }}
            </button>
          }
        </main>
      } @else {
        <div hlmMessageScrollerProvider autoScroll class="min-h-0 flex-1">
          <div hlmMessageScroller class="flex-1">
            <div hlmMessageScrollerViewport>
              <main hlmMessageScrollerContent class="mx-auto w-full max-w-3xl p-4">
                @for (message of chat.messages(); track message.id; let last = $last) {
                  @let text = textOf(message);
                  @if (message.role === "user") {
                    <!-- An action turn also carries a ]]>openui:context part with the form state: show only the message -->
                    <div hlmMessageScrollerItem [messageId]="message.id" scrollAnchor>
                      <div hlmMessage align="end">
                        <div hlmMessageContent>
                          <div hlmBubble align="end" class="self-end">
                            <div
                              hlmBubbleContent
                              class="whitespace-pre-wrap"
                              [textContent]="parseMessage(text).content"
                            ></div>
                          </div>
                        </div>
                      </div>
                    </div>
                  } @else if (text.trim()) {
                    <!-- A reply that failed or was stopped before its first chunk stays empty: skip it -->
                    <div hlmMessageScrollerItem [messageId]="message.id" hlmMessage>
                      <div hlmMessageContent>
                        <openui-renderer
                          [response]="text"
                          [library]="library"
                          [isStreaming]="last && chat.isLoading()"
                          (action)="onAction($event)"
                        />
                      </div>
                    </div>
                  }
                }
                @if (chat.isLoading() && chat.messages().at(-1)?.role === "user") {
                  <div hlmMessage>
                    <div
                      hlmMessageContent
                      class="text-muted-foreground flex-row items-center gap-2"
                    >
                      <hlm-spinner /> Thinking...
                    </div>
                  </div>
                }
                @if (chat.error() && !chat.isLoading()) {
                  <div hlmAlert variant="destructive">
                    <p hlmAlertTitle>Something went wrong</p>
                    <p hlmAlertDescription>{{ chat.error()?.message }}</p>
                    <button
                      hlmBtn
                      variant="outline"
                      size="sm"
                      class="mt-2 w-fit"
                      (click)="chat.reload()"
                    >
                      Retry
                    </button>
                  </div>
                }
              </main>
            </div>
            <button hlmMessageScrollerButton></button>
          </div>
        </div>
      }

      <div class="mx-auto w-full max-w-3xl p-4">
        <app-composer
          [busy]="chat.isLoading()"
          (send)="chat.sendMessage($event)"
          (stop)="chat.stop()"
        />
      </div>
    </div>
  `,
})
export class App {
  protected readonly chat = injectChat({ threadId: "chat", fetcher, queue: "drop" });
  protected readonly library = library;
  protected readonly starters = STARTERS;
  protected readonly textOf = textOf;
  protected readonly parseMessage = parseMessage;
  protected readonly onAction = (event: ActionEvent) => runChatAction(event, this.chat.sendMessage);
}
