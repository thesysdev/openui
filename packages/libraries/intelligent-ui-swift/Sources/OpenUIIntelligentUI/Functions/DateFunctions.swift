// Dates: the clock, formatting and calendar arithmetic. Upstream's lib/functions/dates.ts, in its
// order. A "YYYY-MM-DD" is a calendar day with no time zone; a timestamp or an ISO date-time is
// read in `IntelligentUI.environment.timeZone`.
import Foundation
import OpenUI

enum OIUFnDateStyle: String, OpenUIChoice {
    case date, short, long, weekday, month, time, datetime, iso
}

enum OIUFnStartUnit: String, OpenUIChoice {
    case week, month, year
}

/// The current date and time as an ISO string
@OpenUIName("Now")
@OpenUIFunction
struct OIUNow {
    nonisolated func callAsFunction() throws -> String {
        let now = IntelligentUI.environment.clock()
        guard let ms = OIUFn.DateParser.clip(now.timeIntervalSince1970 * 1000) else {
            throw OIUFunctionError("Invalid Date")
        }
        return OIUFn.CivilTime(milliseconds: ms).iso
    }
}

/// Today's date in the viewer's time zone, as "YYYY-MM-DD"
@OpenUIName("Today")
@OpenUIFunction
struct OIUToday {
    nonisolated func callAsFunction() throws -> String {
        let environment = IntelligentUI.environment
        let now = environment.clock().timeIntervalSince1970 * 1000
        return try OIUFn.parseDate(.number(now), zone: environment.timeZone).isoDay()
    }
}

/// A date as text: "date" Oct 9, 2026 (default), "short" Oct 9, "long" Friday, October 9, 2026, "weekday" Fri, "month" Oct 2026, "time" 9:30 PM, "datetime", "iso" 2026-10-09. Dates are "YYYY-MM-DD", ISO or a timestamp; "time" and "datetime" need a timestamp or an ISO date-time, as a plain date has no time
@OpenUIName("FormatDate")
@OpenUIFunction
struct OIUFormatDate {
    var date: OIUFnTextOrNumber
    var style: OIUFnDateStyle?
    nonisolated func callAsFunction() throws -> String {
        let parsed = try OIUFn.parseDate(date, zone: IntelligentUI.environment.timeZone)
        let style = self.style ?? .date
        if style == .iso { return try parsed.isoDay() }
        // A calendar date formats in UTC, so its day never shifts with the viewer's zone.
        return parsed.local.format(style: style.rawValue)
    }
}

/// The date days later (negative: earlier), as "YYYY-MM-DD"
@OpenUIName("AddDays")
@OpenUIFunction
struct OIUAddDays {
    var date: OIUFnTextOrNumber
    var days: Double
    nonisolated func callAsFunction() throws -> String {
        let day = try OIUFn.parseDate(date, zone: IntelligentUI.environment.timeZone).validDay()
        return try OIUFn.CivilDate.isoDay(Double(day) + days.rounded(.towardZero))
    }
}

/// The date months later (negative: earlier), kept within the month (Jan 31 + 1 is Feb 28), as "YYYY-MM-DD"; 12 months is a year
@OpenUIName("AddMonths")
@OpenUIFunction
struct OIUAddMonths {
    var date: OIUFnTextOrNumber
    var months: Double
    nonisolated func callAsFunction() throws -> String {
        let day = try OIUFn.parseDate(date, zone: IntelligentUI.environment.timeZone).validDay()
        return try OIUFn.CivilDate(day: day).addingMonths(months)
    }
}

/// Calendar days from one date to another (negative if to is earlier)
@OpenUIName("DaysBetween")
@OpenUIFunction
struct OIUDaysBetween {
    var from: OIUFnTextOrNumber
    var to: OIUFnTextOrNumber
    nonisolated func callAsFunction() throws -> Double {
        let zone = IntelligentUI.environment.timeZone
        // Upstream parses `to` first, so its error is the one reported.
        let end = try OIUFn.parseDate(to, zone: zone)
        let start = try OIUFn.parseDate(from, zone: zone)
        // A day outside Date.UTC's range is NaN, as upstream's: the return check rejects it.
        guard let last = end.day, let first = start.day else { return .nan }
        return Double(last - first)
    }
}

/// Whole months from one date to another (negative if to is earlier); @Floor(@MonthsBetween(birthday, @Today()) / 12) is an age
@OpenUIName("MonthsBetween")
@OpenUIFunction
struct OIUMonthsBetween {
    var from: OIUFnTextOrNumber
    var to: OIUFnTextOrNumber
    nonisolated func callAsFunction() throws -> Double {
        let zone = IntelligentUI.environment.timeZone
        let start = try OIUFn.parseDate(from, zone: zone)
        let end = try OIUFn.parseDate(to, zone: zone)
        guard let first = start.day, let last = end.day else { return .nan }
        return Double(OIUFn.CivilDate(day: first).months(until: OIUFn.CivilDate(day: last)))
    }
}

/// First day of the date's "week" (Monday), "month" or "year", as "YYYY-MM-DD"
@OpenUIName("StartOf")
@OpenUIFunction
struct OIUStartOf {
    var date: OIUFnTextOrNumber
    var unit: OIUFnStartUnit
    nonisolated func callAsFunction() throws -> String {
        let day = try OIUFn.parseDate(date, zone: IntelligentUI.environment.timeZone).validDay()
        if unit == .week { return try OIUFn.CivilDate.isoDay(Double(day - OIUFn.floorMod(day + 3, 7))) }
        let civil = OIUFn.CivilDate(day: day)
        let first = OIUFn.CivilDate.days(year: civil.utcYear, month: unit == .month ? civil.month : 1, date: 1)
        return try OIUFn.CivilDate.isoDay(Double(first))
    }
}

// MARK: Shared by the date and data functions

extension OIUFn {
    /// dates.ts `parseDate`: the calendar day (nil when Date.UTC gives NaN for it) and the civil
    /// time it is read at (UTC for a calendar date, the zone's wall time for an instant).
    struct ParsedDate {
        let day: Int?
        let local: CivilTime

        func validDay() throws -> Int {
            guard let day else { throw OIUFunctionError("Invalid Date") }
            return day
        }

        func isoDay() throws -> String { try CivilDate.isoDay(Double(validDay())) }
    }

    static func parseDate(_ value: OIUFnTextOrNumber, zone: TimeZone) throws -> ParsedDate {
        let stamp: Int?
        switch value {
        case .text(let text):
            if let (y, m, d) = DateParser.plainDate(text) {
                let day = CivilDate.days(year: y < 100 ? 1900 + y : y, month: m, date: d)
                let local = CivilTime(milliseconds: day * millisecondsPerDay)
                guard local.date.month == m, local.date.date == d else { throw OIUFunctionError("invalid date \"\(text)\"") }
                return ParsedDate(day: day, local: local)
            }
            stamp = DateParser.milliseconds(text, in: zone)
            guard stamp != nil else { throw OIUFunctionError("invalid date \"\(text)\"") }
        case .number(let number):
            stamp = DateParser.clip(number)
            guard stamp != nil else { throw OIUFunctionError("invalid date \"\(numberText(number))\"") }
        }
        let instant = stamp ?? 0
        let local = CivilTime(milliseconds: instant + offsetMilliseconds(zone, at: instant))
        let day = CivilDate.days(year: local.date.utcYear, month: local.date.month, date: local.date.date)
        return ParsedDate(day: CivilDate.inRange(day) ? day : nil, local: local)
    }
}
