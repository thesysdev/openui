package com.openui.lang

/**
 * lang-core parser/enrich-errors.ts: enrichErrors, buildSignatureHint. Parser diagnostics are
 * built as [OpenUIError]s with their hint at once (the native port has no separate ValidationError).
 */
internal class EnrichErrors(private val defs: OpenUIObject?, private val componentNames: List<String>) {
    /** lang-core enrich-errors.ts: buildSignatureHint. */
    private fun signatureHint(component: String): String? {
        val schema = defs?.get(component) as? OpenUIObject ?: return null
        val properties = schema["properties"] as? OpenUIObject ?: return null
        val required = HashSet<String>()
        (schema["required"] as? OpenUIArray)?.array?.forEach { if (it is OpenUIValue.Str) required.add(it.value) }
        val params = properties.keyArray.joinToString(", ") { if (required.contains(it)) "$it*" else it }
        return "Signature: $component($params) — * marks required"
    }

    /** One enriched parser error (lang-core: a ValidationError mapped by enrichErrors). */
    fun error(code: OpenUIErrorCode, component: String, path: String, message: String, statementId: String?, severity: OpenUIErrorSeverity?): OpenUIError {
        val hint = when (code) {
            OpenUIErrorCode.UnknownComponent -> if (componentNames.isNotEmpty()) "Available components: ${componentNames.joinToString(", ")}" else null
            OpenUIErrorCode.MissingRequired, OpenUIErrorCode.NullRequired -> signatureHint(component)
            OpenUIErrorCode.InlineReserved -> "Declare as a top-level statement: myVar = $component(...)"
            else -> null
        }
        return OpenUIError(OpenUIErrorSource.Parser, code, message, statementId, component, path.ifEmpty { null }, null, hint, severity)
    }
}
