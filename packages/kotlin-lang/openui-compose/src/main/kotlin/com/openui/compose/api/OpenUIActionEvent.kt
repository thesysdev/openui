package com.openui.compose

import com.openui.lang.OpenUIValue
import com.openui.lang.OpenUIObject

/**
 * What a button, list row or link asks the app to do (lang-core parser/types.ts ActionEvent).
 * Closed: handle it with an exhaustive `when`.
 */
public sealed interface OpenUIActionEvent {
    /** `continue_conversation`, `open_url`, or the custom action's name. */
    public val type: String

    /** ActionEvent.params: `{}` or `{context}`, `{url}`, or the custom action's params. */
    public val params: OpenUIValue

    /** The text a chat shows as the user's message. */
    public val humanFriendlyMessage: String

    /** The form the action came from, or null outside a form. */
    public val formName: String?

    /** `{form: {field: {value}}}` when the form has stored a field, else the whole page state, read when the step ran. */
    public val formState: OpenUIStateSnapshot?

    /** `@ToAssistant(message, context)` or a button without an action: send [message] as the next user turn. */
    public class ContinueConversation(
        public val message: String,
        public val context: OpenUIValue?,
        override val formName: String?,
        override val formState: OpenUIStateSnapshot?,
        /**
         * A list row pressed without an action: its item (`{itemIndex, itemTitle}`, react-ui
         * withItemContext), sent as the params. Null otherwise.
         */
        public val item: OpenUIValue? = null,
    ) : OpenUIActionEvent {
        override val type: String get() = "continue_conversation"
        override val params: OpenUIValue get() = when {
            context != null -> OpenUIObject.of("context" to context)
            item is OpenUIObject -> item
            else -> OpenUIObject.Empty
        }
        override val humanFriendlyMessage: String get() = message
        override fun toString(): String = "ContinueConversation($message)"
    }

    /**
     * `@OpenUrl(url)`: [url] as written, a character a URL cannot hold percent-encoded (`a b` gives
     * `a%20b`, as iOS Foundation `URL(string:)`). The renderer does not open it: the app does, in onAction (react-lang). */
    public class OpenUrl(
        public val url: String,
        override val formName: String?,
        override val formState: OpenUIStateSnapshot?,
    ) : OpenUIActionEvent {
        override val type: String get() = "open_url"
        override val params: OpenUIValue get() = OpenUIObject.of("url" to OpenUIValue.of(url))
        override val humanFriendlyMessage: String get() = ""
        override fun toString(): String = "OpenUrl($url)"
    }

    /** A library action `@Name(params)`. */
    public class Custom(
        public val name: String,
        override val params: OpenUIValue,
        override val formName: String?,
        override val formState: OpenUIStateSnapshot?,
    ) : OpenUIActionEvent {
        override val type: String get() = name
        override val humanFriendlyMessage: String get() = ""
        override fun toString(): String = "Custom($name)"
    }
}

