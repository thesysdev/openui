import type { Component } from "svelte";
import { describe, expectTypeOf, it } from "vitest";
import { z } from "zod/v4";
import {
  createLibrary,
  defineComponent,
  type ComponentProps,
  type ComponentRenderProps,
} from "../lib/index.js";
import Live from "./fixtures/Live.svelte";
import Static from "./fixtures/Static.svelte";
import { liveSchema } from "./fixtures/live.schema.js";

const schema = z.object({ title: z.string(), count: z.number().optional() });
type Props = { title: string; count?: number };

describe("ComponentRenderProps", () => {
  it("takes the schema, its z.infer, a plain type or nothing", () => {
    expectTypeOf<ComponentRenderProps<typeof schema>["props"]>().toEqualTypeOf<
      z.infer<typeof schema>
    >();
    expectTypeOf<ComponentRenderProps<z.infer<typeof schema>>["props"]>().toEqualTypeOf<
      z.infer<typeof schema>
    >();
    expectTypeOf<ComponentRenderProps<Props>["props"]>().toEqualTypeOf<Props>();
    expectTypeOf<ComponentRenderProps["props"]>().toEqualTypeOf<Record<string, unknown>>();
  });

  it("defineComponent accepts a component typed by any form and rejects a mismatch", () => {
    const BySchema = {} as Component<ComponentRenderProps<typeof schema>>;
    const ByInfer = {} as Component<ComponentRenderProps<z.infer<typeof schema>>>;
    const ByType = {} as Component<ComponentRenderProps<Props>>;
    const Mismatch = {} as Component<ComponentRenderProps<{ title: number }>>;
    const SchemaMismatch = {} as Component<ComponentRenderProps<typeof liveSchema>>;
    const base = { name: "C", description: "c", props: schema };
    defineComponent({ ...base, component: BySchema });
    defineComponent({ ...base, component: ByInfer });
    defineComponent({ ...base, component: ByType });
    // @ts-expect-error props do not match the schema
    defineComponent({ ...base, component: Mismatch });
    // @ts-expect-error typed by another schema
    defineComponent({ ...base, component: SchemaMismatch });
    // A .svelte component typed `ComponentRenderProps<typeof schema>` (checked by svelte-check)
    defineComponent({ name: "Live", description: "l", props: liveSchema, component: Live });
  });

  it("defineComponent accepts a component that ignores its props", () => {
    const NoProps = {} as Component<Record<string, never>>;
    const WrongProps = {} as Component<{ props: { title: number } }>;
    const base = { name: "C", description: "c", props: schema };
    defineComponent({ ...base, component: NoProps });
    // A .svelte component without $props() (checked by svelte-check)
    defineComponent({ ...base, component: Static });
    // @ts-expect-error props do not match the schema
    defineComponent({ ...base, component: WrongProps });
  });

  it("ComponentProps adds the schema's fields at the top level", () => {
    expectTypeOf<ComponentProps<typeof schema>["title"]>().toEqualTypeOf<string>();
    expectTypeOf<ComponentProps<typeof schema>["count"]>().toEqualTypeOf<number | undefined>();
    expectTypeOf<ComponentProps<typeof schema>["props"]>().toEqualTypeOf<z.infer<typeof schema>>();
    // A field named like one of the three props is reachable through `props` only
    const reserved = z.object({ props: z.string(), title: z.string() });
    expectTypeOf<ComponentProps<typeof reserved>["props"]>().toEqualTypeOf<
      z.infer<typeof reserved>
    >();
  });

  it("defineComponent accepts a component that takes the fields and rejects a mismatch", () => {
    const Flat = {} as Component<ComponentProps<typeof schema>>;
    const Plain = {} as Component<{ title: string; count?: number }>;
    const WrongType = {} as Component<{ title: number }>;
    const Extra = {} as Component<{ title: string; missing: string }>;
    const base = { name: "C", description: "c", props: schema };
    const flat = defineComponent({ ...base, component: Flat });
    // A component written without this package: its props are the schema's fields
    const plain = defineComponent({ ...base, name: "P", component: Plain });
    // @ts-expect-error a field of another type
    defineComponent({ ...base, component: WrongType });
    // @ts-expect-error a required prop the schema does not have
    defineComponent({ ...base, component: Extra });
    // Components of different schemas go into one library
    createLibrary({ root: "C", components: [flat, plain] });
  });
});
