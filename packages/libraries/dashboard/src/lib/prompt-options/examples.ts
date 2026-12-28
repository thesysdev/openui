/*
 * Short example Dashboard programs for the prompt. They show the things a model most often gets
 * wrong: root first, the story order (a lead Section with one Kpis strip, then Rows of Cards),
 * raw numbers with a Format, previous values beside current ones, and a filter whose $variable
 * changes the data. Models copy statement names and titles too, so both say what a section shows.
 */

/** Written-in data keyed by a period filter, so the filter changes every number it should. */
const FILTERED_EXAMPLE = `root = Dashboard([filters, lead, revenue])
$period = "30d"
filters = FilterBar([PeriodPicker($period, [{value: "7d", label: "7D"}, {value: "30d", label: "30D"}]), CompareToggle("Previous period", true)])
lead = Section("", [Kpis([Kpi("Revenue", k[$period].rev, {type: "currency-compact", currency: "USD"}, k[$period].revPrev), Kpi("Orders", k[$period].orders, "number", k[$period].ordersPrev), Kpi("Average order", k[$period].aov, {type: "currency-precise", currency: "USD"}, k[$period].aovPrev)])])
revenue = Section("Revenue over time and by channel", [Row([Card("Revenue", [TimeSeries(t[$period].labels, [Series("Revenue", t[$period].values, t[$period].previous)], "area", {type: "currency-compact", currency: "USD"})], "two-thirds", "USD"), Card("Revenue by channel", [Donut(["Online", "Retail", "Wholesale"], c[$period], {type: "currency-compact", currency: "USD"}, "Total")], "third", "USD")])])
k = {"7d": {rev: 96400, revPrev: 91200, orders: 1284, ordersPrev: 1190, aov: 75.08, aovPrev: 76.64}, "30d": {rev: 412600, revPrev: 398200, orders: 5460, ordersPrev: 5310, aov: 75.57, aovPrev: 74.99}}
t = {"7d": {labels: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], values: [12100, 13400, 12800, 14200, 15100, 15600, 13200], previous: [11800, 12600, 12900, 13100, 14000, 14600, 12200]}, "30d": {labels: ["Oct 5", "Oct 12", "Oct 19", "Oct 26"], values: [99000, 101000, 102400, 110200], previous: [97200, 99800, 98600, 102600]}}
c = {"7d": [52300, 31200, 12900], "30d": [228000, 131000, 53600]}`;

/** No filters: a breakdown, a ranking where lower is better, and a detail table. */
const BREAKDOWN_EXAMPLE = `root = Dashboard([lead, tickets, agents])
lead = Section("", [Kpis([Kpi("Open tickets", 184, "number", 212, "down"), Kpi("Resolved this week", 96, "number", 88), Kpi("Satisfaction", 94.2, "percent", 92.8)])])
tickets = Section("Where tickets come from", [Row([Card("Tickets by product area", [Bars(["Billing", "Login", "Reports", "Integrations", "Mobile app"], [Series("Tickets", [58, 44, 37, 29, 16], [64, 51, 30, 33, 34])], "number")], "half", "Open · this week vs last"), Card("Slowest queues", [Leaderboard(["Enterprise", "Billing", "Onboarding", "General"], [9.4, 6.1, 4.8, 2.2], {type: "number", suffix: " h"}, [8.2, 6.9, 5.5, 2.4], "down")], "half", "Median hours to first reply")])])
agents = Section("Agent performance", [Row([Card("Agents", [Table([Column("Agent", ["Priya", "Marco", "Aiko", "Sam"], "primary"), Column("Resolved", [31, 27, 22, 16], "number", "number"), Column("Satisfaction", [97.1, 94.8, 93.2, 90.4], "number", "percent"), Column("Status", ["On track", "On track", "On track", "Behind"], "badge", null, {"On track": "good", "Behind": "warning"})])], "full")])])`;

/**
 * Live data: @DateRange turns the date filter's value, a preset key or a custom "from..to"
 * range alike, into dates for a tool's arguments and a query string's bounds, and gives the
 * period before for the Kpis' previous. A SearchFilter's $variable searches the Table. The tool
 * names and the SQL stand in for the host's own. The `earlier` query skips auto-refresh because
 * it covers the previous reporting period.
 */
const LIVE_EXAMPLE = `root = Dashboard([filters, lead, revenue, channels])
$range = "30d"
$q = ""
r = @DateRange($range)
during = "day BETWEEN '" + r.start + "' AND '" + r.end + "'"
before = "day BETWEEN '" + r.previousStart + "' AND '" + r.previousEnd + "'"
totals = Query("run_sql", {query: "SELECT sum(revenue) AS revenue, sum(orders) AS orders FROM daily_sales WHERE " + during}, {rows: []}, 60)
earlier = Query("run_sql", {query: "SELECT sum(revenue) AS revenue, sum(orders) AS orders FROM daily_sales WHERE " + before}, {rows: []})
byDay = Query("run_sql", {query: "SELECT day, revenue FROM daily_sales WHERE " + during + " ORDER BY day"}, {rows: []}, 60)
byChannel = Query("sales_by_channel", {from: r.start, to: r.end}, {rows: []}, 60)
now = @First(totals.rows)
prev = @First(earlier.rows)
filters = FilterBar([DateRangeFilter($range, [{value: "7d", label: "Last 7 days"}, {value: "30d", label: "Last 30 days"}, {value: "90d", label: "Last 90 days"}]), SearchFilter($q, "Search channels…")])
lead = Section("", [Kpis([Kpi("Revenue", now.revenue, {type: "currency-compact", currency: "USD"}, prev.revenue), Kpi("Orders", now.orders, "number", prev.orders)])])
revenue = Section("Revenue over time", [Row([Card("Revenue by day", [TimeSeries(byDay.rows.day, [Series("Revenue", byDay.rows.revenue)], "area", {type: "currency-compact", currency: "USD"})], "full", "USD")])])
channels = Section("Sales by channel", [Row([Card("Channels", [Table([Column("Channel", byChannel.rows.channel, "primary"), Column("Revenue", byChannel.rows.revenue, "number", {type: "currency", currency: "USD"}), Column("Orders", byChannel.rows.orders, "number", "number")], 10, false, $q)], "full")])])`;

/**
 * One list, live data first. The prompt builder appends `examples` and `toolExamples` alike, and
 * OpenUI Cloud forwards only `examples`, so a second list would not reach the model there.
 */
export const examples: string[] = [LIVE_EXAMPLE, FILTERED_EXAMPLE, BREAKDOWN_EXAMPLE];
