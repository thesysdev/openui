<script setup lang="ts">
import type { ComponentRenderProps } from "@openuidev/vue-lang";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { TableSchema } from "./definitions";

const p = defineProps<ComponentRenderProps<typeof TableSchema>>();
</script>

<template>
  <Table>
    <TableCaption v-if="p.props.caption">{{ p.props.caption }}</TableCaption>
    <TableHeader>
      <TableRow>
        <TableHead v-for="(column, i) in p.props.columns ?? []" :key="i">{{ column }}</TableHead>
      </TableRow>
    </TableHeader>
    <TableBody>
      <TableRow v-for="(row, r) in p.props.rows ?? []" :key="r">
        <TableCell v-for="(cell, c) in row ?? []" :key="c">{{ cell }}</TableCell>
      </TableRow>
    </TableBody>
  </Table>
</template>
