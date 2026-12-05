// The library's 59 functions (upstream's lib/functions, `functions` in index.ts), in upstream's
// order. Generic functions the model calls as @Name(args) to compute inside a page: edit lists held
// in $variables, do the math, format text and dates, and shape Query rows for charts. They are pure
// except @Random, @Pick, @Shuffle, @Now and @Today, which read the FunctionEnvironment (as do the
// date functions for the viewer's time zone). A bad argument makes a call null, as upstream's.
package com.openui.intelligentui.functions

import com.openui.compose.OpenUIFunctionDefinition

internal val intelligentUIFunctions: List<OpenUIFunctionDefinition> = listOf(
    // Lists (lists.ts)
    AppendFunction, PrependFunction, ConcatFunction, RemoveFunction, RemoveAtFunction, UpdateFunction,
    ToggleFunction, IncludesFunction, FindFunction, IndexOfFunction, TakeFunction, SliceFunction,
    UniqueFunction, ReverseFunction, RangeFunction, PickFunction, ShuffleFunction, FlattenFunction,
    ChunkFunction,
    // Numbers (numbers.ts)
    PowFunction, SqrtFunction, RandomFunction, ClampFunction, PercentFunction, LerpFunction,
    AllocateFunction, PaymentFunction, ConvertFunction,
    // Text (text.ts)
    FormatFunction, JoinFunction, PluralFunction, PadFunction, UpperFunction, LowerFunction, TrimFunction,
    CapitalizeFunction, SplitFunction, ReplaceFunction, DurationFunction, DefaultFunction,
    // Colors (colors.ts)
    MixColorFunction,
    // Dates (dates.ts)
    NowFunction, TodayFunction, FormatDateFunction, AddDaysFunction, AddMonthsFunction, DaysBetweenFunction,
    MonthsBetweenFunction, StartOfFunction,
    // Data (data.ts)
    GroupByFunction, PivotFunction, TopFunction, BetweenFunction, BucketFunction, CumulativeFunction,
    MovingAvgFunction, ChangeFunction, HistogramFunction, StatsFunction,
)
