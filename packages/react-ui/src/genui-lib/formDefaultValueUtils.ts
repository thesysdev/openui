"use client";

import { useIsStreaming, useSetFieldValue } from "@openuidev/react-lang";
import React from "react";

type DefaultFieldConfig = {
  componentType: string;
  name: string;
  existingValue: unknown;
  defaultValue: unknown;
};

export function useHydrateDefaultFieldValue({
  formName,
  componentType,
  name,
  existingValue,
  defaultValue,
}: {
  formName?: string;
  componentType: string;
  name: string;
  existingValue: unknown;
  defaultValue: unknown;
}) {
  const fields = React.useMemo(
    () => [{ componentType, name, existingValue, defaultValue }],
    [componentType, name, existingValue, defaultValue],
  );

  useHydrateDefaultFieldValues({ formName, fields });
}

export function useHydrateDefaultFieldValues({
  formName,
  fields,
}: {
  formName?: string;
  fields: DefaultFieldConfig[];
}) {
  const setFieldValue = useSetFieldValue();
  const isStreaming = useIsStreaming();

  React.useEffect(() => {
    if (isStreaming) {
      return;
    }

    fields.forEach(({ componentType, name, existingValue, defaultValue }) => {
      if (existingValue === undefined && defaultValue !== undefined) {
        setFieldValue(formName, componentType, name, defaultValue, false);
      }
    });
  }, [fields, formName, isStreaming, setFieldValue]);
}

type CheckedItem = { props?: { name?: string; defaultChecked?: boolean } } | undefined;

/**
 * The value a CheckBoxGroup or SwitchGroup shows before it is changed: each item's name mapped
 * to its `defaultChecked`. Undefined when no item is checked by default, so nothing is sent.
 */
export function checkedItemsDefault(items: CheckedItem[]): Record<string, boolean> | undefined {
  // A model can write one item instead of a list; the group renders nothing then
  if (!Array.isArray(items) || !items.some((item) => item?.props?.defaultChecked)) return undefined;
  const result: Record<string, boolean> = {};
  for (const item of items) {
    if (item?.props?.name) result[item.props.name] = item.props.defaultChecked ?? false;
  }
  return result;
}
