// lang-core parser/types.ts `ActionEvent` (type, params, humanFriendlyMessage, formState, formName),
// as a closed type. react-lang useOpenUIState `triggerAction` builds them (Runtime/Actions.swift).
import Foundation

/// What the user asked for. Switch over it exhaustively; the library never opens URLs itself.
public enum OpenUIActionEvent: Sendable {
    /// `@ToAssistant(message, context?)`, or a press with no action: send `message` as the user's
    /// next turn. `context` is the action's context value, when it has one.
    case continueConversation(message: String, context: OpenUIValue?, OpenUIActionContext)
    /// `@OpenUrl(url)` or a tapped markdown link. Open it only after checking it (see `allowedURL`).
    case openURL(URL, OpenUIActionContext)
    /// A library action (`defineAction`), with its evaluated params.
    case custom(name: String, params: OpenUIValue, OpenUIActionContext)

    /// lang-core's `type`: "continue_conversation", "open_url", or the custom action's name.
    public var type: String {
        switch self {
        case .continueConversation: return "continue_conversation"
        case .openURL: return "open_url"
        case .custom(let name, _, _): return name
        }
    }

    /// lang-core's `params`: `{context}` (or `{}`), `{url}` with the URL as the model wrote it, or the
    /// custom action's params.
    public var params: OpenUIValue {
        switch self {
        case .continueConversation(_, let context, let c):
            if let params = c.legacyParams { return params }
            return context.map { .record([("context", $0)]) } ?? .record([])
        case .openURL(_, let c): return .record([("url", .string(c.writtenURL ?? ""))])
        case .custom(_, let params, _): return params
        }
    }

    /// The text a chat shows for the user's turn (the message, or "" for open-URL and custom actions).
    public var humanFriendlyMessage: String { context.humanFriendlyMessage }
    /// The enclosing form's name, nil outside a form.
    public var formName: String? { context.formName }
    /// The form's state (`{formName: {field: {value}}}`), or the whole page state outside a form.
    public var formState: OpenUIState? { context.formState }

    /// The URL, only when it is http or https (nil for every other event and scheme).
    public var allowedURL: URL? {
        guard case .openURL(let url, _) = self, let scheme = url.scheme?.lowercased(), scheme == "http" || scheme == "https" else { return nil }
        return url
    }

    /// The context every case carries.
    public var context: OpenUIActionContext {
        switch self {
        case .continueConversation(_, _, let c), .openURL(_, let c), .custom(_, _, let c): return c
        }
    }
}

/// The parts of an event every case shares.
public struct OpenUIActionContext: Sendable {
    public let humanFriendlyMessage: String
    public let formName: String?
    public let formState: OpenUIState?
    /// For open-URL events: the URL exactly as written.
    let writtenURL: String?
    /// The params of a press with an item context and no action (react-lang's legacy
    /// `{type: "continue_conversation", params}` path, which react-ui `withItemContext` builds).
    let legacyParams: OpenUIValue?

    init(humanFriendlyMessage: String, formName: String?, formState: OpenUIState?, writtenURL: String? = nil,
         legacyParams: OpenUIValue? = nil) {
        self.humanFriendlyMessage = humanFriendlyMessage; self.formName = formName; self.formState = formState
        self.writtenURL = writtenURL; self.legacyParams = legacyParams
    }

    /// The value of the field `name` of this event's form, unwrapped from `{value: ...}` (nil when
    /// the form has no such field).
    public func fieldValue(_ name: String) -> OpenUIValue? {
        guard let formName, let form = formState?[formName], let entry = form[key: name] else { return nil }
        return entry[key: "value"] ?? entry
    }
}
