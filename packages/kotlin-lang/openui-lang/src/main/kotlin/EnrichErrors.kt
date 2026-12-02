package dev.openui.lang

/**
 * lang-core parser/enrich-errors.ts: enrichErrors, buildSignatureHint. Parser diagnostics are
 * built as [OpenUIError]s with their hint at once (the native port has no separate ValidationError).
 */
internal class EnrichErrors(private val defs: PropObject?, private val componentNames: List<String>) {
    /** lang-core enrich-errors.ts: buildSignatureHint. */
    private fun signatureHint(component: String): String? {
        val schema = defs?.get(component) as? PropObject ?: return null
        val properties = schema["properties"] as? PropObject ?: return null
        val required = HashSet<String>()
        (schema["required"] as? PropArray)?.array?.forEach { if (it is PropValue.Str) required.add(it.value) }
        val params = properties.keyArray.joinToString(", ") { if (required.contains(it)) "$it*" else it }
        return "Signature: $component($params) — * marks required"
    }

    /** One enriched parser error (lang-core: a ValidationError mapped by enrichErrors). */
    fun error(code: OpenUIError.Code, component: String, path: String, message: String, statementId: String?, severity: OpenUIError.Severity?): OpenUIError {
        val hint = when (code) {
            OpenUIError.Code.UnknownComponent -> if (componentNames.isNotEmpty()) "Available components: ${componentNames.joinToString(", ")}" else null
            OpenUIError.Code.MissingRequired, OpenUIError.Code.NullRequired -> signatureHint(component)
            OpenUIError.Code.InlineReserved -> "Declare as a top-level statement: myVar = $component(...)"
            else -> null
        }
        return OpenUIError(OpenUIError.Source.Parser, code, message, statementId, component, path.ifEmpty { null }, null, hint, severity)
    }
}
