// The allowance every photo under one budget shares (openui-rs's PhotoBudget):
// at most `concurrentLoads` downloads at once, `budgetRasterBytes` of decoded
// frames held, and `queuedLoads` waiting. openui-rs keeps one budget per
// AppKit window and closes it with the window; here a budget belongs to a view
// tree through the environment. The process shares `PhotoBudget.shared` unless
// a host gives a scene (or any subtree) its own with `.intelligentPhotoBudget()`,
// which closes it when that view leaves the screen.
//
// A reservation's life is one state machine. Its stage is written only by the
// transitions `admit`, `begin`, `finish`, `release` and `releaseAll`, which
// are also the only code that changes `charged`. A transition whose starting
// stage doesn't match refuses and changes nothing. A download slot is held
// exactly while a hold is Acquired or Loading, so `active` counts those holds.
import Observation
import os
import SwiftUI

@MainActor final class PhotoBudget {
    /// The budget a view tree uses unless a host gives it its own.
    nonisolated static let shared = PhotoBudget()

    /// Set by `close()`: a closed budget holds nothing and admits nothing
    /// until `reopen()`.
    private(set) var closed = false
    private(set) var charged = 0

    private struct Waiter {
        let id: UUID
        let scope: Scope
        let continuation: CheckedContinuation<Reservation?, Never>
    }

    /// The budget's record of one reservation. A hold returns its slot and
    /// bytes only by leaving `holds`, and it can leave only once.
    private struct Hold {
        enum Stage {
            case acquired
            case loading(Task<PhotoRaster?, Never>)
            case holding(PhotoRaster)
        }   // Released: absent from `holds`.

        let scopeID: UUID
        /// The charge taken at admission, the most this hold may ever charge.
        let reserved: Int
        var stage: Stage
        weak var handle: Reservation?

        var holdsSlot: Bool {
            if case .holding = stage { false } else { true }
        }

        var bytes: Int {
            if case .holding(let raster) = stage { raster.bytes } else { reserved }
        }
    }

    enum ReleaseReason {
        /// The caller released or dropped its handle.
        case dropped
        /// The load returned no raster.
        case failed
        /// The load returned a raster larger than the reservation.
        case oversized
        /// The photo's scope was cancelled (it left the screen or its viewport).
        case scope
        /// The budget closed.
        case closed
    }

    private var waiters: [Waiter] = []
    private var holds: [UUID: Hold] = [:]
    var queued: Int { waiters.count }
    /// The downloads in progress: holds that are Acquired or Loading.
    var active: Int { holds.values.filter(\.holdsSlot).count }

    nonisolated init() {}

    /// Releases everything and admits nothing until `reopen()`.
    func close() {
        guard !closed else { return }
        closed = true
        releaseAll(scope: nil, .closed)
    }

    func reopen() { closed = false }

    func makeScope() -> Scope { Scope(budget: self) }

    /// One appearance of a photo on screen. Cancelling it releases what the
    /// photo reserved and drops its queued loads.
    @MainActor final class Scope {
        fileprivate let budget: PhotoBudget
        fileprivate let id = UUID()
        private(set) var cancelled = false

        fileprivate init(budget: PhotoBudget) {
            self.budget = budget
        }

        /// Whether the scope may still admit, load and show. Once false it
        /// stays false: the photo makes a fresh scope when it appears again.
        var isCurrent: Bool { !cancelled && !budget.closed }

        func reserve() async -> Reservation? { await budget.reserve(in: self) }

        func cancel() {
            guard !cancelled else { return }
            cancelled = true
            budget.releaseAll(scope: id, .scope)
        }
    }

    private func reserve(in scope: Scope) async -> Reservation? {
        let id = UUID()
        return await withTaskCancellationHandler {
            await withCheckedContinuation { continuation in
                guard scope.isCurrent, !Task.isCancelled, waiters.count < PhotoLimits.queuedLoads else {
                    continuation.resume(returning: nil)
                    return
                }
                waiters.append(Waiter(id: id, scope: scope, continuation: continuation))
                admitWaitingLoads()
            }
        } onCancel: {
            Task { @MainActor in self.cancelWaiter(id) }
        }
    }

    private func cancelWaiter(_ id: UUID) {
        if let index = waiters.firstIndex(where: { $0.id == id }) {
            waiters.remove(at: index).continuation.resume(returning: nil)
        }
    }

    private func admitWaitingLoads() {
        // Each pass drops an invalid waiter or admits one. Queue insertion
        // bounds the total work of this scan.
        for _ in 0..<PhotoLimits.queuedLoads {
            guard let next = waiters.first else { return }
            guard next.scope.isCurrent else {
                waiters.removeFirst()
                next.continuation.resume(returning: nil)
                continue
            }
            guard let reservation = admit(next) else { return }
            waiters.removeFirst()
            next.continuation.resume(returning: reservation)
        }
    }

    // MARK: Transitions

    /// Queued → Acquired. Takes a slot and the maximum raster charge and
    /// registers them with the waiter's scope in one step. Nil, changing
    /// nothing, when there is no room.
    private func admit(_ waiter: Waiter) -> Reservation? {
        transition {
            let reserved = PhotoLimits.decodedImageBytes
            guard !closed, holds[waiter.id] == nil, active < PhotoLimits.concurrentLoads,
                  charged + reserved <= PhotoLimits.budgetRasterBytes else { return nil }
            let reservation = Reservation(budget: self, id: waiter.id)
            holds[waiter.id] = Hold(scopeID: waiter.scope.id, reserved: reserved, stage: .acquired, handle: reservation)
            charged += reserved
            return reservation
        }
    }

    /// Acquired → Loading: starts the hold's one download. Nil, without
    /// calling `start`, in any other stage: a slot serves one load.
    private func begin(_ id: UUID, _ start: () -> Task<PhotoRaster?, Never>) -> Task<PhotoRaster?, Never>? {
        transition {
            guard var hold = holds[id], case .acquired = hold.stage else { return nil }
            let task = start()
            hold.stage = .loading(task)
            holds[id] = hold
            return task
        }
    }

    /// Loading → Holding when the raster fits the reservation: the slot is
    /// spent and the charge becomes the raster's actual bytes, which never
    /// grows it. Loading → Released for no raster or one larger than the
    /// reservation. False, changing nothing, in any other stage.
    private func finish(_ id: UUID, _ raster: PhotoRaster?) -> Bool {
        transition {
            guard let hold = holds[id], case .loading = hold.stage else { return false }
            guard let raster else {
                release(id, .failed)
                return false
            }
            guard raster.bytes <= hold.reserved else {
                release(id, .oversized)
                return false
            }
            var next = hold
            next.stage = .holding(raster)
            holds[id] = next
            charged -= hold.reserved - raster.bytes
            next.handle?.raster = raster
            // The slot is free: admit the next waiter.
            admitWaitingLoads()
            return true
        }
    }

    /// Any live stage → Released: returns the slot and bytes the hold still
    /// has, cancels its download and clears the handle's raster. Does nothing
    /// for a hold that was already released.
    fileprivate func release(_ id: UUID, _ reason: ReleaseReason) {
        transition {
            // Removal is the only way out of `holds`, so this runs once per hold.
            guard let hold = holds.removeValue(forKey: id) else { return }
            if case .loading(let task) = hold.stage { task.cancel() }
            charged -= hold.bytes
            hold.handle?.raster = nil
            admitWaitingLoads()
        }
    }

    /// Releases every hold and drops every waiter in the scope, or in the
    /// whole budget for nil, whatever stage each reservation has reached.
    private func releaseAll(scope scopeID: UUID?, _ reason: ReleaseReason) {
        transition {
            let dropped = waiters.filter { scopeID == nil || $0.scope.id == scopeID }
            waiters.removeAll { scopeID == nil || $0.scope.id == scopeID }
            for waiter in dropped { waiter.continuation.resume(returning: nil) }
            let released = holds.compactMap { scopeID == nil || $0.value.scopeID == scopeID ? $0.key : nil }
            for id in released { release(id, reason) }
        }
    }

    /// The caller's handle to one hold. `release()` gives back whatever the
    /// hold still has; the budget may have released it already. The photo
    /// releases it when it disappears; dropping the last reference releases
    /// it too, a moment later on the main actor.
    @MainActor @Observable final class Reservation {
        @ObservationIgnored private let budget: PhotoBudget
        @ObservationIgnored fileprivate let id: UUID

        /// The loaded raster while the hold is Holding, nil in every other
        /// stage. Set only by `finish` and cleared by `release`, so a released
        /// hold stops being drawn.
        fileprivate(set) var raster: PhotoRaster?

        fileprivate init(budget: PhotoBudget, id: UUID) {
            self.budget = budget
            self.id = id
        }

        /// Spends the reservation's slot on one load. Returns false without a
        /// request when the slot was already spent or released, and false when
        /// the load fails. On true, `raster` holds the result.
        ///
        /// `loader` is a test seam: production callers use the default.
        func load(_ source: PhotoSource, size: PhotoSize,
                  loader: @escaping @Sendable (PhotoSource, PhotoSize) async -> PhotoRaster? = PhotoLoader.load)
            async -> Bool {
            guard !budget.closed, !Task.isCancelled,
                  let task = budget.begin(id, { Task { await loader(source, size) } })
            else { return false }
            let raster = await withTaskCancellationHandler {
                await task.value
            } onCancel: {
                task.cancel()
            }
            return budget.finish(id, raster)
        }

        func release() { budget.release(id, .dropped) }

        deinit {
            let budget = budget, id = id
            Task { @MainActor in budget.release(id, .dropped) }
        }
    }

    // MARK: Invariants

    /// The violated invariants, empty when the budget is consistent.
    func audit() -> [String] {
        var violations: [String] = []
        var sum = 0
        for hold in holds.values {
            switch hold.stage {
            case .acquired, .loading:
                if hold.handle?.raster != nil { violations.append("a hold shows a raster before it loaded") }
            case .holding(let raster):
                if let shown = hold.handle?.raster, shown.bytes != raster.bytes {
                    violations.append("a hold shows \(shown.bytes) bytes but charges \(raster.bytes)")
                }
            }
            if hold.bytes > hold.reserved { violations.append("a hold charges over its reservation") }
            sum += hold.bytes
        }
        if charged != sum { violations.append("charged \(charged) is not the holds' sum \(sum)") }
        if charged < 0 || charged > PhotoLimits.budgetRasterBytes {
            violations.append("charged \(charged) is outside 0...\(PhotoLimits.budgetRasterBytes)")
        }
        if active > PhotoLimits.concurrentLoads { violations.append("active \(active) is over \(PhotoLimits.concurrentLoads)") }
        if closed, !holds.isEmpty || !waiters.isEmpty {
            violations.append("closed budget keeps \(holds.count) holds and \(waiters.count) waiters")
        }
        return violations
    }

    /// Called with the violations when an audit fails. Tests install it.
    /// With none installed, the first violation is logged.
    static var onViolation: (([String]) -> Void)?
    private static var loggedViolation = false
    private static let log = Logger(subsystem: "OpenUIIntelligentUI", category: "PhotoBudget")
    private var depth = 0

    /// Runs one transition. Nested transitions are audited once, when the
    /// outermost one returns. Debug builds only: the audit is O(holds).
    private func transition<T>(_ body: () -> T) -> T {
        depth += 1
        defer {
            depth -= 1
            #if DEBUG
            if depth == 0 { reportViolations(audit()) }
            #endif
        }
        return body()
    }

    private func reportViolations(_ violations: [String]) {
        guard !violations.isEmpty else { return }
        if let onViolation = Self.onViolation {
            onViolation(violations)
            return
        }
        // A library never asserts over its own bookkeeping: log once and carry on.
        guard !Self.loggedViolation else { return }
        Self.loggedViolation = true
        Self.log.fault("Photo budget invariant violated: \(violations.joined(separator: "; "), privacy: .public)")
    }
}

extension EnvironmentValues {
    /// The photo budget of this view tree.
    @Entry var photoBudget: PhotoBudget = .shared
}

public extension View {
    /// Gives the Intelligent UI photos below this view their own allowance
    /// (four downloads at once, 32 MB of decoded frames) instead of the
    /// process-wide one, as openui-rs gives each window its own. Apply it at
    /// a scene's root for per-scene limits. While the view is off screen the
    /// budget is closed and holds nothing.
    func intelligentPhotoBudget() -> some View {
        modifier(OwnPhotoBudget())
    }
}

private struct OwnPhotoBudget: ViewModifier {
    @State private var budget = PhotoBudget()

    func body(content: Content) -> some View {
        content
            .environment(\.photoBudget, budget)
            .onAppear { budget.reopen() }
            .onDisappear { budget.close() }
    }
}
