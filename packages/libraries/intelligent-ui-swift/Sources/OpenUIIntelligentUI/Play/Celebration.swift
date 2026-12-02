// Celebration: upstream's lib/Celebration over components/Celebration
// (openui-rs's CelebrationDrawing, CONFORMANCE.md #186). Confetti over the
// answer when its condition turns true after something the person did.
// Upstream portals 70 pieces to the page body, fixed above everything and
// ignoring the pointer; openui-rs puts them in a borderless child window.
// Here the program's root container hosts them in a SwiftUI overlay the size
// of the root viewport that takes no input (Play/CelebrationHost.swift), and
// counts the person's presses in the program. Celebration itself draws
// nothing in place. Under Reduce Motion nothing shows, as upstream's
// `display: none`.
import OpenUI
import SwiftUI

/// Bursts confetti when its condition turns true, e.g. Celebration($score == 5) at the end of a quiz.
@OpenUIName("Celebration")
@OpenUIComponent
struct OIUCelebration: View {
    var when: Bool
    @Environment(\.openUIIsStreaming) private var isStreaming
    @Environment(\.reducesMotion) private var reducesMotion
    @Environment(\.celebrationClock) private var clock
    @Environment(\.celebrationActivity) private var activity
    @State private var trigger = CelebrationTrigger()
    /// The host's press count when this appeared: only later presses count.
    @State private var pressesAtAppear: Int? = nil
    @State private var burst = 0
    @State private var burstID = UUID()

    private struct Input: Equatable {
        let when: Bool
        let paused: Bool
    }

    /// The burst the host draws: nil when not bursting or under Reduce Motion.
    private var shown: UUID? { burst > 0 && !reducesMotion ? burstID : nil }

    var body: some View {
        // Upstream's `props.when === true`; paused is `useIsStreaming()`.
        let input = Input(when: when, paused: isStreaming)
        Color.clear
            .frame(width: 0, height: 0)
            .accessibilityHidden(true)
            .onChange(of: shown, initial: true) { old, new in activity?.replace(old, with: new) }
            .onAppear { pressesAtAppear = activity?.presses }
            .onDisappear {
                activity?.replace(shown, with: nil)
                burst = 0
            }
            .onChange(of: input, initial: true) { _, input in
                let acted = (activity?.presses ?? 0) > (pressesAtAppear ?? activity?.presses ?? 0)
                if trigger.update(when: input.when, paused: input.paused, acted: acted) {
                    burst += 1
                    burstID = UUID()
                }
            }
            .task(id: burst) {
                guard burst > 0 else { return }
                do { try await clock.sleep(for: Confetti.lifetime) } catch { return }
                burst = 0
            }
    }
}

/// When to burst: on a `false → true` change of `when`, and only after a
/// pointer press or key press since the Celebration appeared, so a chat
/// restored with its condition already true does not replay it. While
/// paused (the answer is still streaming) changes are ignored, and the last
/// value seen is kept, so the change shows once the answer settles.
struct CelebrationTrigger: Equatable {
    private(set) var was: Bool?

    mutating func update(when: Bool, paused: Bool, acted: Bool) -> Bool {
        guard !paused else { return false }
        defer { was = when }
        return was == false && when && acted
    }
}
