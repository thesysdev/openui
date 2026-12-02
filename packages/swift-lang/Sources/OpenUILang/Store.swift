// lang-core runtime/store.ts: createStore (get, set, initialize, getSnapshot). Change notification
// (subscribe) belongs to the renderer: `set` and `initialize` return whether anything changed.

/// lang-core `Store`: `$name` values, with pristine tracking (a key still holding its declared
/// default, which a later parse may replace). A value type; copy it to fork state.
public struct Store: Sendable {
    private var values = ObjectBuilder()
    private var pristine = Set<String>()
    private var cachedSnapshot: PropObject = .empty

    public init() {}

    /// lang-core `get` (nil when the name was never set).
    public func get(_ name: String) -> PropValue? { values.get(name) }

    /// lang-core `getSnapshot`: every value, in first-set order (the same instance until a change).
    public var snapshot: PropObject { cachedSnapshot }

    /// lang-core `set`. `pristine: true` restores a declared default (`@Reset`). Writing the same value
    /// (or a plain object with the same own values) changes nothing. Returns whether the value changed.
    @discardableResult
    public mutating func set(_ name: String, _ value: PropValue, pristine isPristine: Bool = false) -> Bool {
        if isPristine { pristine.insert(name) } else { pristine.remove(name) }
        if let existing = values.get(name) {
            if sameValue(existing, value) { return false }
            if let a = existing.objectValue, let b = value.objectValue, a.keys.count == b.keys.count,
               a.keys.allSatisfy({ k in b.get(k).map { sameValue($0, a.get(k)!) } ?? false }) { return false }
        }
        values.set(name, value)
        cachedSnapshot = values.build()
        return true
    }

    /// Removes `name` (native: lang-core's store never deletes; a renamed form's entry is dropped).
    /// Returns whether it was there.
    @discardableResult
    public mutating func remove(_ name: String) -> Bool {
        guard values.get(name) != nil else { return false }
        values.remove(name)
        pristine.remove(name)
        cachedSnapshot = values.build()
        return true
    }

    /// lang-core `initialize`: `persisted` values win and stop being pristine; a declared default
    /// fills a missing key or replaces a pristine one. Keys are never deleted. Returns whether anything changed.
    @discardableResult
    public mutating func initialize(defaults: PropObject, persisted: PropObject) -> Bool {
        var changed = false
        for (key, value) in persisted.pairs {
            pristine.remove(key)
            if values.get(key).map({ !sameValue($0, value) }) ?? true { values.set(key, value); changed = true }
        }
        for (key, value) in defaults.pairs {
            if let existing = values.get(key) {
                if pristine.contains(key) && !sameValue(existing, value) { values.set(key, value); changed = true }
            } else {
                values.set(key, value); pristine.insert(key); changed = true
            }
        }
        if changed { cachedSnapshot = values.build() }
        return changed
    }
}
