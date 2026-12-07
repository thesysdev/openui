<script lang="ts">
  import { parseMessage, Renderer, type ActionEvent, type OpenUIError } from "@openuidev/svelte-lang";
  import { createChat } from "@tanstack/ai-svelte";
  import ArrowUpIcon from "@lucide/svelte/icons/arrow-up";
  import SquareIcon from "@lucide/svelte/icons/square";
  import SquarePenIcon from "@lucide/svelte/icons/square-pen";
  import { runAction } from "$lib/chat/actions";
  import { fetcher, textOf } from "$lib/chat/stream";
  import * as Alert from "$lib/components/ui/alert";
  import * as Bubble from "$lib/components/ui/bubble";
  import { Button } from "$lib/components/ui/button";
  import * as InputGroup from "$lib/components/ui/input-group";
  import * as Message from "$lib/components/ui/message";
  import * as MessageScroller from "$lib/components/ui/message-scroller";
  import { Spinner } from "$lib/components/ui/spinner";
  import { library } from "$lib/openui/library";

  const starters = [
    {
      displayText: "Startup dashboard",
      prompt: "Build a startup analytics dashboard with key metric stats, a monthly revenue bar chart, a user growth line chart, a key metrics table, and follow-ups.",
    },
    {
      displayText: "Market watch",
      prompt: "Fetch stock prices for AAPL, NVDA, GOOGL, and TSLA. Show a market overview with a comparison table, a callout for the biggest mover, and a bar chart comparing all four. Add follow-ups.",
    },
    {
      displayText: "Event RSVP",
      prompt: "Create an event RSVP form for a tech summit with an info callout, and a form with inputs for name and email, a select for ticket tier, and a textarea for dietary needs. Add follow-ups.",
    },
    { displayText: "Weather in Tokyo", prompt: "What is the weather in Tokyo right now?" },
  ];

  const chat = createChat({ threadId: "chat", fetcher, queue: "drop" });
  let draft = $state("");

  function submit(event?: Event) {
    event?.preventDefault();
    if (chat.isLoading || !draft.trim()) return;
    void chat.sendMessage(draft.trim());
    draft = "";
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) submit(event);
  }

  const onAction = (event: ActionEvent) => runAction(event, chat.sendMessage);

  // The renderer keeps the last good output, so errors are only logged
  function onError(errors: OpenUIError[]) {
    if (errors.length && !chat.isLoading) console.warn("OpenUI errors", errors);
  }
</script>

<div class="flex h-dvh flex-col">
  <header class="flex h-14 shrink-0 items-center justify-between border-b px-4">
    <h1 class="flex items-center gap-2 font-semibold">
      <img src="/favicon.svg" alt="" class="h-5" />OpenUI + Svelte
    </h1>
    <Button variant="ghost" size="icon" aria-label="New chat" title="New chat" onclick={chat.clear}>
      <SquarePenIcon />
    </Button>
  </header>

  <div class={["flex min-h-0 flex-1 flex-col", !chat.messages.length && "justify-center"]}>
    {#if !chat.messages.length}
      <!-- Welcome: conversation starters above the composer -->
      <main class="mx-auto flex max-w-3xl flex-wrap justify-center gap-2 px-4">
        {#each starters as starter (starter.displayText)}
          <Button variant="outline" size="sm" onclick={() => chat.sendMessage(starter.prompt)}>{starter.displayText}</Button>
        {/each}
      </main>
    {:else}
      <main class="min-h-0 flex-1">
        <MessageScroller.Provider autoScroll>
          <MessageScroller.Root>
            <MessageScroller.Viewport>
              <MessageScroller.Content class="mx-auto max-w-3xl gap-6 p-4">
                {#each chat.messages as message, index (message.id)}
                  {@const text = textOf(message)}
                  <!-- A reply that failed or was stopped before its first chunk stays empty: skip it -->
                  {#if text.trim()}
                    <MessageScroller.Item messageId={message.id} scrollAnchor={message.role === "user"}>
                      {#if message.role === "user"}
                        <!-- An action turn also carries a `]]>openui:context` part with the form state: show only the message -->
                        <Message.Root align="end">
                          <Message.Content>
                            <Bubble.Root align="end" class="self-end">
                              <Bubble.Content class="whitespace-pre-wrap">{parseMessage(text).content}</Bubble.Content>
                            </Bubble.Root>
                          </Message.Content>
                        </Message.Root>
                      {:else}
                        <Message.Root>
                          <Message.Content>
                            <Renderer response={text} {library} isStreaming={chat.isLoading && index === chat.messages.length - 1} {onAction} {onError} />
                          </Message.Content>
                        </Message.Root>
                      {/if}
                    </MessageScroller.Item>
                  {/if}
                {/each}
                {#if chat.isLoading && chat.messages.at(-1)?.role === "user"}
                  <MessageScroller.Item messageId="thinking">
                    <Message.Root>
                      <Message.Content>
                        <div class="text-muted-foreground flex items-center gap-2"><Spinner /> Thinking...</div>
                      </Message.Content>
                    </Message.Root>
                  </MessageScroller.Item>
                {/if}
                {#if chat.error && !chat.isLoading}
                  <Alert.Root variant="destructive">
                    <Alert.Title>Something went wrong</Alert.Title>
                    <Alert.Description>
                      <p>{chat.error.message}</p>
                      <Button variant="outline" size="sm" class="mt-2" onclick={chat.reload}>Retry</Button>
                    </Alert.Description>
                  </Alert.Root>
                {/if}
              </MessageScroller.Content>
            </MessageScroller.Viewport>
          </MessageScroller.Root>
        </MessageScroller.Provider>
      </main>
    {/if}

    <form class="mx-auto w-full max-w-3xl p-4" onsubmit={submit}>
      <InputGroup.Root>
        <InputGroup.Textarea bind:value={draft} {onkeydown} placeholder="Ask anything..." aria-label="Message" class="max-h-48 min-h-10" />
        <InputGroup.Addon align="block-end">
          {#if chat.isLoading}
            <InputGroup.Button variant="default" size="icon-sm" class="ml-auto" aria-label="Stop" onclick={chat.stop}>
              <SquareIcon />
            </InputGroup.Button>
          {:else}
            <InputGroup.Button type="submit" variant="default" size="icon-sm" class="ml-auto" aria-label="Send" disabled={!draft.trim()}>
              <ArrowUpIcon />
            </InputGroup.Button>
          {/if}
        </InputGroup.Addon>
      </InputGroup.Root>
    </form>
  </div>
</div>
