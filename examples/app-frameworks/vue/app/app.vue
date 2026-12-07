<script setup lang="ts">
import { ArrowUp, CircleAlert, Square, SquarePen } from "@lucide/vue";
import { parseMessage, Renderer, type ActionEvent, type OpenUIError } from "@openuidev/vue-lang";
import { useChat } from "@tanstack/ai-vue";
import { ref } from "vue";
import { library } from "@/components/openui/library";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupTextarea } from "@/components/ui/input-group";
import { Message, MessageContent } from "@/components/ui/message";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller";
import { Spinner } from "@/components/ui/spinner";
import { runAction } from "@/lib/chat";
import { fetcher, textOf } from "@/lib/stream";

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

const { messages, sendMessage, stop, isLoading, error, reload, clear } = useChat({ threadId: "chat", fetcher, queue: "drop" });
const draft = ref("");

function submit() {
  if (isLoading.value || !draft.value.trim()) return;
  void sendMessage(draft.value.trim());
  draft.value = "";
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    submit();
  }
}

const onAction = (event: ActionEvent) => runAction(event, sendMessage);

// The renderer keeps the last good output, so errors are only logged
function onError(errors: OpenUIError[]) {
  if (errors.length && !isLoading.value) console.warn("OpenUI errors", errors);
}
</script>

<template>
  <div class="flex h-dvh flex-col">
    <header class="flex h-14 shrink-0 items-center justify-between border-b px-4">
      <h1 class="flex items-center gap-2 font-semibold">
        <img src="/favicon.svg" alt="" class="h-5" />OpenUI + Vue
      </h1>
      <Button variant="ghost" size="icon" aria-label="New chat" title="New chat" @click="clear">
        <SquarePen />
      </Button>
    </header>

    <div :class="['flex min-h-0 flex-1 flex-col', !messages.length && 'justify-center']">
      <!-- Welcome: conversation starters above the composer -->
      <main v-if="!messages.length" class="mx-auto flex max-w-3xl flex-wrap justify-center gap-2 px-4">
        <Button v-for="starter in starters" :key="starter.displayText" variant="outline" size="sm" @click="sendMessage(starter.prompt)">
          {{ starter.displayText }}
        </Button>
      </main>

      <MessageScrollerProvider v-else auto-scroll default-scroll-position="last-anchor">
        <MessageScroller class="flex-1">
          <MessageScrollerViewport>
            <main class="mx-auto max-w-3xl p-4">
              <MessageScrollerContent class="gap-6">
                <template v-for="(message, i) in messages" :key="message.id">
                  <!-- A reply that failed or was stopped before its first chunk stays empty: skip it -->
                  <MessageScrollerItem v-if="textOf(message).trim()" :message-id="message.id" :scroll-anchor="message.role === 'user'">
                    <!-- An action turn also carries a `]]>openui:context` part with the form state: show only the message -->
                    <Message v-if="message.role === 'user'" align="end">
                      <MessageContent>
                        <Bubble align="end" class="self-end">
                          <BubbleContent class="whitespace-pre-wrap">{{ parseMessage(textOf(message)).content }}</BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                    <Message v-else>
                      <MessageContent>
                        <Renderer.Root
                          :response="textOf(message)"
                          :library="library"
                          :is-streaming="isLoading && i === messages.length - 1"
                          @action="onAction"
                          @error="onError"
                        >
                          <Renderer.Content class="min-w-0" data-role="assistant" />
                        </Renderer.Root>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                </template>

                <Message v-if="isLoading && messages.at(-1)?.role === 'user'">
                  <MessageContent class="text-muted-foreground flex-row items-center gap-2">
                    <Spinner /> Thinking...
                  </MessageContent>
                </Message>
                <Alert v-if="error && !isLoading" variant="destructive">
                  <CircleAlert />
                  <AlertTitle>Something went wrong</AlertTitle>
                  <AlertDescription>
                    <p>{{ error.message }}</p>
                    <Button variant="outline" size="sm" class="mt-2" @click="reload">Retry</Button>
                  </AlertDescription>
                </Alert>
              </MessageScrollerContent>
            </main>
          </MessageScrollerViewport>
          <MessageScrollerButton />
        </MessageScroller>
      </MessageScrollerProvider>

      <form class="mx-auto w-full max-w-3xl p-4 pt-2" @submit.prevent="submit">
        <InputGroup>
          <InputGroupTextarea
            v-model="draft"
            placeholder="Ask anything..."
            aria-label="Message"
            class="max-h-48 min-h-10"
            @keydown="onKeydown"
          />
          <InputGroupAddon align="block-end">
            <InputGroupButton
              v-if="isLoading"
              type="button"
              variant="default"
              size="icon-sm"
              class="ml-auto rounded-full"
              aria-label="Stop"
              @click="stop"
            >
              <Square class="fill-current" />
            </InputGroupButton>
            <InputGroupButton
              v-else
              type="submit"
              variant="default"
              size="icon-sm"
              class="ml-auto rounded-full"
              aria-label="Send"
              :disabled="!draft.trim()"
            >
              <ArrowUp />
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
      </form>
    </div>
  </div>
</template>
