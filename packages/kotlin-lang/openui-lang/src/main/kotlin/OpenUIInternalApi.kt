package com.openui.lang

/**
 * Marks declarations that OpenUI's own modules share (the Compose runtime, component libraries, the
 * code openui-ksp generates) but that are not part of the public API: they may change in any release. Apps do not
 * need them; using one requires `@OptIn(OpenUIInternalApi::class)`.
 */
@RequiresOptIn(
    message = "Internal to OpenUI's own libraries and generated code; it may change in any release.",
    level = RequiresOptIn.Level.ERROR,
)
@Retention(AnnotationRetention.BINARY)
@Target(
    AnnotationTarget.CLASS,
    AnnotationTarget.FUNCTION,
    AnnotationTarget.PROPERTY,
    AnnotationTarget.TYPEALIAS,
    AnnotationTarget.CONSTRUCTOR,
)
public annotation class OpenUIInternalApi
