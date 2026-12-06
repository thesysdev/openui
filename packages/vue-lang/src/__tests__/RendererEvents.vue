<!-- Type test (vue-tsc, run by `ci`): @action, @error and @state-update on <Renderer> are typed.
     Pins the `as unknown as RendererComponent` cast in Renderer.ts. -->
<script setup lang="ts">
import { z } from "zod/v4";
import { defineAction, type ActionEvent, type OpenUIError } from "../index.js";
import { Renderer, RendererRoot } from "../Renderer.js";
import { library } from "./fixtures.js";

const copy = defineAction({
  name: "Copy",
  description: "Copies text",
  params: z.object({ text: z.string() }),
});
const withActions = library.extend({ actions: { add: [copy] } });

const onAction = (event: ActionEvent) => event.type;
const onError = (errors: OpenUIError[]) => errors.length;
const onStateUpdate = (state: Record<string, unknown>) => state;
const takesString = (text: string) => text;
const takesNumber = (n: number) => n;
</script>

<template>
  <Renderer
    :response="null"
    :library="library"
    @action="onAction"
    @error="onError"
    @state-update="onStateUpdate"
  />
  <Renderer :response="null" :library="withActions" @action="onAction" />
  <Renderer
    :response="null"
    :library="withActions"
    @action="(e) => e.type === 'Copy' && takesString(e.params.text)"
  />
  <Renderer.Root
    :response="null"
    :library="withActions"
    @action="(e) => e.type === 'Copy' && takesString(e.params.text)"
  />
  <RendererRoot
    :response="null"
    :library="withActions"
    @action="(e) => e.type === 'Copy' && takesString(e.params.text)"
  />
  <!-- @vue-expect-error Copy's params have no `nope` -->
  <RendererRoot
    :response="null"
    :library="withActions"
    @action="(e) => e.type === 'Copy' && e.params.nope"
  />
  <!-- @vue-expect-error the handler does not take an ActionEvent -->
  <Renderer :response="null" :library="library" @action="takesNumber" />
  <!-- @vue-expect-error the handler does not take the errors -->
  <Renderer :response="null" :library="library" @error="takesNumber" />
  <!-- @vue-expect-error Copy's params have no `nope` -->
  <Renderer
    :response="null"
    :library="withActions"
    @action="(e) => e.type === 'Copy' && e.params.nope"
  />
</template>
