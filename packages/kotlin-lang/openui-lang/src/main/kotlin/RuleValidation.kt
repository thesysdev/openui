package com.openui.lang

/** lang-core utils/validation.ts: ParsedRule. Structural equality. */
public class ParsedRule(public val type: String, public val arg: PropValue?) {
    override fun equals(other: Any?): Boolean = other is ParsedRule && other.type == type && other.arg == arg
    override fun hashCode(): Int = type.hashCode() * 31 + (arg?.hashCode() ?: 0)
    override fun toString(): String = if (arg == null) type else "$type:$arg"
}

/** lang-core utils/validation.ts: parseStructuredRules. `{required: true, minLength: 5}`; false and null values are skipped. */
public fun parseStructuredRules(rules: PropValue): List<ParsedRule> {
    if (rules !is PropObject) return emptyList()
    val out = ArrayList<ParsedRule>()
    for (i in rules.keyArray.indices) {
        val v = rules.valueArray[i]
        if (v is PropValue.Null || (v is PropValue.Bool && !v.value)) continue
        out.add(if (v is PropValue.Bool) ParsedRule(rules.keyArray[i], null) else ParsedRule(rules.keyArray[i], v))
    }
    return out
}

/**
 * lang-core utils/validation.ts: validate. The first failing rule's message, or null when the value
 * passes. Unknown rule types are skipped. `pattern` runs on the bounded [RegExp]; a pattern JS rejects,
 * or one that reaches the step or memory limit, passes.
 */
public fun validateRules(value: PropValue, rules: List<ParsedRule>): String? = try {
    var message: String? = null
    for (rule in rules) { message = RuleValidation.check(rule.type, value, rule.arg); if (message != null) break }
    message
} catch (e: SizeLimitExceeded) {
    throw OpenUIException(OpenUIError.sizeLimit(null))
}

internal object RuleValidation {
    /** lang-core validation.ts: isEmpty, iterative over `{value: ...}` wrappers. */
    fun isEmpty(value0: PropValue): Boolean {
        var value = value0
        while (true) {
            if (value is PropValue.Null || (value is PropValue.Str && value.value.isEmpty())) return true
            if (value is PropArray && value.size == 0) return true
            if (value is PropObject) {
                val inner = value["value"]
                if (inner != null) { value = inner; continue }
                return value.size == 0
            }
            if (value is ElementNode || value is ActionPlan || value is ReactiveAssign) return false
            return false
        }
    }

    /** ECMA ToNumber (`Number(x)`). */
    private fun toNumber(v: PropValue?): Double = when (v) {
        null -> Double.NaN
        is PropValue.Null -> if (v.isAbsent) Double.NaN else 0.0
        is PropValue.Bool -> if (v.value) 1.0 else 0.0
        is PropValue.Num -> v.value
        is PropValue.Str -> JsCoercion.stringToNumber(v.value)
        is PropArray, is PropObject, is ElementNode, is ActionPlan, is ReactiveAssign -> JsCoercion.stringToNumber(JsCoercion.toJsString(v))
    }

    private fun num(d: Double): String = JsCoercion.numToStr(d)

    /** The validator's message, or null (lang-core builtInValidators, an own lookup). */
    fun check(type: String, value: PropValue, arg: PropValue?): String? {
        when (type) {
            "required" -> {
                if (isEmpty(value)) return "This field is required"
                if (value is PropObject) {
                    val vals = value.valueArray
                    if (vals.isNotEmpty() && vals.all { it is PropValue.Bool } && vals.none { (it as PropValue.Bool).value }) return "At least one option is required"
                }
                return null
            }
            "email" -> {
                if (isEmpty(value)) return null
                if (value !is PropValue.Str) return "Please enter a valid email"
                return if (RegExp.test("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$", value.value) != false) null else "Please enter a valid email"
            }
            "url" -> {
                if (isEmpty(value)) return null
                if (value !is PropValue.Str) return "Please enter a valid URL"
                return if (WhatwgUrl.valid(value.value)) null else "Please enter a valid URL"
            }
            "numeric" -> {
                if (isEmpty(value)) return null
                if (value is PropValue.Num && !value.value.isNaN()) return null
                if (value is PropValue.Str && !JsCoercion.parseFloat(value.value).isNaN() && JsCoercion.trim(value.value).isNotEmpty()) return null
                return "Must be a number"
            }
            "min", "max" -> {
                if (isEmpty(value)) return null
                val n = if (value is PropValue.Num) value.value else JsCoercion.parseFloat(JsCoercion.toJsString(value))
                if (n.isNaN()) return null
                val bound = toNumber(arg)
                return if (type == "min") (if (n >= bound) null else "Must be at least ${num(bound)}")
                else (if (n <= bound) null else "Must be no more than ${num(bound)}")
            }
            "minLength", "maxLength" -> {
                if (isEmpty(value)) return null
                if (value !is PropValue.Str) return null
                val bound = toNumber(arg)
                val len = value.value.length.toDouble()
                return if (type == "minLength") (if (len >= bound) null else "Must be at least ${num(bound)} characters")
                else (if (len <= bound) null else "Must be no more than ${num(bound)} characters")
            }
            "pattern" -> {
                if (isEmpty(value)) return null
                if (value !is PropValue.Str || arg !is PropValue.Str) return null
                return if (RegExp.test(arg.value, value.value) != false) null else "Invalid format"
            }
        }
        return null
    }
}
