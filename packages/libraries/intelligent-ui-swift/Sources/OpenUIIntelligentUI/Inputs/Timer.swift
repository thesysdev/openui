// Timer: upstream's lib/Timer over components/Timer: a countdown with start, pause and reset that
// writes `seconds - 1` into its value once a second and stops at 0, so other statements can react.
// The value is its binding, or else its own field named by statement, then label (upstream's
// `useStateField(useFieldName(label, statementId), seconds)`). The time is `h:mm:ss` or `m:ss` at
// 32/640 with tabular digits, the success colour when done; the buttons are the kit's small solid
// and ghost Button, which wrap under the time when the line is too narrow.
import OpenUI
@_spi(OpenUIIntelligentUIParts) import OpenUIIntelligentUI
import SwiftUI

extension EnvironmentValues {
    /// The clock the countdown's one-second ticks sleep on. Tests may set a controlled clock here.
    @Entry var timerClock: any Clock<Duration> = ContinuousClock()
}

/// Countdown with start, pause and reset. It counts the bound seconds down to 0, so other statements can react, e.g. $left == 0.
@OpenUIName("Timer")
@OpenUIComponent
struct OIUTimer: View {
    @OpenUIBinding var seconds: Double
    var label: String?
    @Environment(\.openUIStatementId) private var statementId
    @Environment(\.intelligentTheme) private var theme
    @Environment(\.timerClock) private var clock
    @State private var generatedName = OIUFieldName.generated()
    @State private var countdown = TimerCountdown()

    var body: some View {
        let name = OIUFieldName.resolve(statementId: statementId, label: label, generated: generatedName)
        OpenUIFormField(name, value: $seconds) { field in
            let value = field.$value
            let left = TimerCountdown.left(field.value)
            let phase = countdown.phase(left: left)
            let read = VStack(alignment: .leading, spacing: 2) {
                if let label, !label.isEmpty {
                    Text(verbatim: label)
                        .font(layoutFont(size: 14, weight: 560))
                        .oiuLineHeight(14 * 1.4, size: 14)
                        .foregroundStyle(theme.ink.color)
                }
                Text(verbatim: TimerCountdown.clock(left))
                    .font(layoutFont(size: 32, weight: 640).monospacedDigit())
                    .tracking(-0.32)
                    .foregroundStyle((phase == .done ? theme.success : theme.ink).color)
                    .lineLimit(1)
            }
            let actions = HStack(spacing: 8) {
                OIUButtonView(label: countdown.toggleTitle(left: left), icon: countdown.running ? "pause" : "play",
                              look: ButtonLook(variant: .solid, size: .sm),
                              enabled: field.enabled && left != 0) {
                    countdown.toggle(value, enabled: field.enabled, clock: clock)
                }
                .fixedSize()
                OIUButtonView(label: "Reset", icon: "rotate-ccw", look: ButtonLook(variant: .ghost, size: .sm),
                              enabled: field.enabled && countdown.startedAt != nil) {
                    countdown.reset(value, enabled: field.enabled)
                }
                .fixedSize()
            }
            // flex-wrap with space-between: the buttons sit at the end of the line, or wrap under
            // the time when the line is too narrow.
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 12) {
                    read
                    Spacer(minLength: 0)
                    actions
                }
                VStack(alignment: .leading, spacing: 12) {
                    read
                    actions
                }
            }
            .padding(.vertical, 12)
            .padding(.horizontal, 16)
            .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading)
            .overlay {
                RoundedRectangle(cornerRadius: theme.radiusLg, style: .circular)
                    .strokeBorder(theme.border.color, lineWidth: 1)
                    .allowsHitTesting(false)
            }
            .accessibilityElement(children: .contain)
            .accessibilityLabel(Text(verbatim: label ?? "Timer"))
            .accessibilityAddTraits(.updatesFrequently)
            .onChange(of: field.enabled) { _, enabled in if !enabled { countdown.stop() } }
        }
        // The countdown stops when the Timer leaves the screen.
        .onDisappear { countdown.stop() }
    }
}

/// What the countdown is doing, apart from the value it counts: upstream's `running` and
/// `startedAt` state with its `setInterval`.
@MainActor @Observable
final class TimerCountdown {
    private(set) var running = false
    /// What Reset goes back to: the value when the countdown first started.
    private(set) var startedAt: Double?
    @ObservationIgnored private var ticking: Task<Void, Never>?

    enum Phase: Equatable { case idle, running, done }

    /// upstream's `left`: the value floored, never below 0, and 0 when it isn't finite.
    static func left(_ value: Double) -> Double {
        value.isFinite ? max(0, value.rounded(.down)) : 0
    }

    func phase(left: Double) -> Phase {
        left == 0 && startedAt != nil ? .done : running ? .running : .idle
    }

    /// The first button's label: Start, Pause or Resume.
    func toggleTitle(left: Double) -> String {
        running ? "Pause" : startedAt == nil || left == 0 ? "Start" : "Resume"
    }

    /// Start, pause or resume. Refused, changing nothing, where the button is disabled.
    func toggle(_ value: Binding<Double>, enabled: Bool, clock: any Clock<Duration>) {
        let left = Self.left(value.wrappedValue)
        guard enabled, left != 0 else { return }
        if !running && startedAt == nil { startedAt = left }
        running.toggle()
        ticking?.cancel()
        ticking = nil
        guard running else { return }
        ticking = Task { [weak self] in
            await Self.tick(every: clock) { [weak self] in
                self?.tick(value) ?? false
            }
        }
    }

    /// Stops and restores the value from the first start. Refused where the button is disabled.
    func reset(_ value: Binding<Double>, enabled: Bool) {
        guard enabled, let startedAt else { return }
        stop()
        value.wrappedValue = startedAt
        self.startedAt = nil
    }

    /// Stops ticking, as when the Timer leaves the screen.
    func stop() {
        running = false
        ticking?.cancel()
        ticking = nil
    }

    /// One interval tick. Reads the latest value, not the one from the start, as upstream's `live`
    /// ref does. Returns whether to keep ticking. A write the program refuses (while streaming)
    /// leaves the count where it is until the next tick.
    private func tick(_ value: Binding<Double>) -> Bool {
        guard running else { return false }
        let next = max(0, Self.left(value.wrappedValue) - 1)
        value.wrappedValue = next
        if next == 0, Self.left(value.wrappedValue) == 0 {
            running = false
            ticking = nil
        }
        return running
    }

    /// setInterval at 1000 ms: each tick is due a whole second after the start, however late the
    /// one before it ran.
    private static func tick<C: Clock>(every clock: C, _ body: @MainActor () -> Bool) async where C.Duration == Duration {
        var deadline = clock.now.advanced(by: .seconds(1))
        while !Task.isCancelled {
            do { try await clock.sleep(until: deadline, tolerance: nil) } catch { return }
            guard !Task.isCancelled, body() else { return }
            deadline = deadline.advanced(by: .seconds(1))
        }
    }

    /// upstream's `clock`: `h:mm:ss` from an hour up, else `m:ss`.
    static func clock(_ seconds: Double) -> String {
        let hours = (seconds / 3600).rounded(.down)
        let minutes = (seconds.truncatingRemainder(dividingBy: 3600) / 60).rounded(.down)
        let rest = seconds.truncatingRemainder(dividingBy: 60)
        func padded(_ n: Double) -> String {
            let text = OIUFn.numberText(n)
            return text.count < 2 ? "0" + text : text
        }
        let mm = hours != 0 ? padded(minutes) : OIUFn.numberText(minutes)
        return (hours != 0 ? OIUFn.numberText(hours) + ":" : "") + mm + ":" + padded(rest)
    }
}
