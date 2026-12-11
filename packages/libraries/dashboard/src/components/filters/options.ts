export interface Option {
  value: string;
  label?: string;
}

/** A filter's valid options, with a loaded list beside fixed ones ([all, loaded]) read as one list. */
export function options(list: (Option | Option[])[] | undefined): Option[] {
  if (!Array.isArray(list)) return [];
  return list
    .flat()
    .filter((option): option is Option => !!option && typeof (option as Option).value === "string");
}
