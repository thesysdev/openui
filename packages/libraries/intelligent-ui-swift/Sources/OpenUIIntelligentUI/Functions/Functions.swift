// The library's 59 functions (upstream's lib/functions, `functions` in index.ts), in upstream's
// order, and what the impure ones read: @Now and @Today the clock, the date functions the
// viewer's time zone, @Random, @Pick and @Shuffle the random draws.
//
// Each function is an `@OpenUIFunction` struct whose stored properties are upstream's params in
// order, so the spec and the prompt equal upstream's (except Pivot's result, `any[]` where
// upstream's is `Record<string, string | number>[]`: README, Differences from the TypeScript library). The bodies follow
// upstream's JavaScript (number text, Intl's en-US output, Date's parsing and calendar rules);
// upstream's own results are replayed in Tests/OpenUIIntelligentUITests/FunctionReplayTests.swift.
import Foundation
import OpenUI
import os

extension IntelligentUI {
    /// The 59 functions, in upstream's order.
    public static var functions: [any OpenUIFunctionType.Type] {
        [
            // Lists (lists.ts)
            OIUAppend.self, OIUPrepend.self, OIUConcat.self, OIURemove.self, OIURemoveAt.self, OIUUpdate.self,
            OIUToggle.self, OIUIncludes.self, OIUFind.self, OIUIndexOf.self, OIUTake.self, OIUSlice.self,
            OIUUnique.self, OIUReverse.self, OIURange.self, OIUPick.self, OIUShuffle.self, OIUFlatten.self,
            OIUChunk.self,
            // Numbers (numbers.ts)
            OIUPow.self, OIUSqrt.self, OIURandom.self, OIUClamp.self, OIUPercent.self, OIULerp.self,
            OIUAllocate.self, OIUPayment.self, OIUConvert.self,
            // Text (text.ts)
            OIUFormat.self, OIUJoin.self, OIUPlural.self, OIUPad.self, OIUUpper.self, OIULower.self, OIUTrim.self,
            OIUCapitalize.self, OIUSplit.self, OIUReplace.self, OIUDuration.self, OIUDefault.self,
            // Colors (colors.ts)
            OIUMixColor.self,
            // Dates (dates.ts)
            OIUNow.self, OIUToday.self, OIUFormatDate.self, OIUAddDays.self, OIUAddMonths.self, OIUDaysBetween.self,
            OIUMonthsBetween.self, OIUStartOf.self,
            // Data (data.ts)
            OIUGroupBy.self, OIUPivot.self, OIUTop.self, OIUBetween.self, OIUBucket.self, OIUCumulative.self,
            OIUMovingAvg.self, OIUChange.self, OIUHistogram.self, OIUStats.self,
        ]
    }

    /// What the impure functions read. Set `IntelligentUI.environment` to fix them (tests, previews,
    /// a replay); the default is the system's.
    public struct FunctionEnvironment: Sendable {
        /// The current time (@Now, @Today).
        public var clock: @Sendable () -> Date
        /// The viewer's time zone: @Today, and the dates the functions read from a timestamp or an
        /// ISO date-time.
        public var timeZone: TimeZone
        /// A draw in [0, 1), as `Math.random()` (@Random, @Pick, @Shuffle).
        public var random: @Sendable () -> Double

        public init(clock: @escaping @Sendable () -> Date = Date.init,
                    timeZone: TimeZone = .autoupdatingCurrent,
                    random: @escaping @Sendable () -> Double = { Double.random(in: 0..<1) }) {
            self.clock = clock
            self.timeZone = timeZone
            self.random = random
        }

        /// The system clock, the current time zone and the system's random numbers.
        public static var system: FunctionEnvironment { FunctionEnvironment() }
    }

    private static let environmentLock = OSAllocatedUnfairLock(initialState: FunctionEnvironment.system)

    /// What the impure functions read at each call. Safe to set from any thread; a call reads
    /// it once.
    public static var environment: FunctionEnvironment {
        get { environmentLock.withLock { $0 } }
        set { environmentLock.withLock { $0 = newValue } }
    }
}
