// lang-core runtime/store.ts through the parser's `Store` (the only holder of state values), plus
// change signals for views: one `VersionCell` per key a view read, bumped when that key changes
// (react's useSyncExternalStore, scoped to the readers of one key).
import Observation

/// A change signal: views read `version` to depend on one key or one form error.
@MainActor
@Observable
final class VersionCell {
    var version = 0
}

@MainActor
final class StateStore {
    private(set) var store = LangStore()
    /// Bumped on every change (query re-evaluation and the unwrapped snapshot key on it).
    private(set) var version = 0
    private var cells: [String: VersionCell] = [:]
    private var unwrapped: (version: Int, object: LangObject)?

    /// A key's value; the calling view depends on that key from now on.
    func read(_ key: String) -> OpenUIValue? {
        _ = cell(key).version
        return store.get(key)
    }

    /// A key's value, untracked (for actions and payloads).
    func get(_ key: String) -> OpenUIValue? { store.get(key) }

    var snapshot: LangObject { store.snapshot }

    /// lang-core `store.set`. Returns whether the value changed.
    @discardableResult
    func set(_ key: String, _ value: OpenUIValue, pristine: Bool = false) -> Bool {
        guard store.set(key, value, pristine: pristine) else { return false }
        changed([key])
        return true
    }

    /// Removes a key (a renamed form's entry). Returns whether it was there.
    @discardableResult
    func remove(_ key: String) -> Bool {
        guard store.remove(key) else { return false }
        changed([key])
        return true
    }

    /// lang-core `store.initialize`: declared defaults and persisted (`$`) values. No user change.
    func initialize(defaults: LangObject, persisted: LangObject) {
        let keys = defaults.keys + persisted.keys
        let before = keys.map { store.get($0) }
        guard store.initialize(defaults: defaults, persisted: persisted) else { return }
        changed(zip(keys, before).filter { key, old in old.map { $0 != store.get(key) } ?? true }.map(\.0))
    }

    /// react-lang `getState`: the snapshot with each top-level `{value: ...}` entry unwrapped
    /// (`unwrapFieldValue`). Built only when such an entry exists, once per store version.
    var evaluationState: LangObject {
        if let u = unwrapped, u.version == version { return u.object }
        let snap = store.snapshot
        var object = snap
        if snap.entries.contains(where: { Self.fieldValue($0.value) != nil }) {
            object = LangObject(snap.entries.map { ($0.key, Self.fieldValue($0.value) ?? $0.value) })
        }
        unwrapped = (version, object)
        return object
    }

    /// `unwrapFieldValue`: the `value` of a non-array object that has one.
    static func fieldValue(_ v: OpenUIValue) -> OpenUIValue? {
        if case .object(let o) = v.kind, let inner = o["value"] { return inner }
        return nil
    }

    private func cell(_ key: String) -> VersionCell {
        if let c = cells[key] { return c }
        let c = VersionCell()
        cells[key] = c
        return c
    }

    private func changed(_ keys: [String]) {
        version += 1
        for key in keys { cells[key]?.version += 1 }
    }
}
