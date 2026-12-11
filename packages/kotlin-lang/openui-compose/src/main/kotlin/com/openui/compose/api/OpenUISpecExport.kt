package com.openui.compose

import com.openui.lang.OpenUIInternalApi
import java.io.File

/**
 * Build-time tool behind the Gradle task `openuiExportSpec` (the com.openui plugin): writes
 * a library's LibrarySpec JSON ([OpenUILibrary.specJson]) to a file, for the backend that builds the
 * system prompt from it (lang-core `generateSystemPrompt`, or the openui CLI).
 *
 * Arguments: `<class>.<property> <output file> [<prompt options>]`, where the property is a top-level `val` (class
 * `<File>Kt`, e.g. `com.example.AppLibraryKt.AppLibrary`), a `val` of an `object`
 * (`com.example.Libraries.App`), a function without arguments of either, or an extension property
 * on [OpenUILibrary.Companion] (`com.example.components.StandardLibraryKt.Standard`) giving an
 * [OpenUILibrary]. The OpenUI Gradle plugin passes the module's exported library (`openui { library = "AppLibrary" }`).
 * The optional third argument is an [OpenUIPromptOptions] the same way, `<class>.<property>` (a top-level
 * `val` of any file of the module or of a dependency, or a `val` of an `object`): openui-ksp finds the
 * one `openui { promptOptions = "AppPromptOptions" }` names and records its reference, which the Gradle
 * plugin passes here. The file is then `{...spec, promptOptions}`, as `openui generate --spec` writes it.
 * Not used at runtime.
 */
@OpenUIInternalApi
public object OpenUISpecExport {
    @JvmStatic
    public fun main(args: Array<String>) {
        require(args.size == 2 || args.size == 3) {
            "usage: OpenUISpecExport <class>.<property> <output file> [<prompt options>]"
        }
        val loaded = load(args[0])
        val library = loaded as? OpenUILibrary
            ?: throw IllegalArgumentException("openuiExportSpec: ${args[0]} is not an OpenUILibrary (${loaded?.javaClass?.name})")
        val promptOptions = args.getOrNull(2)?.takeIf { it.isNotEmpty() }?.let { reference ->
            val value = load(reference)
            value as? OpenUIPromptOptions
                ?: throw IllegalArgumentException("openuiExportSpec: $reference is not an OpenUIPromptOptions (${value?.javaClass?.name})")
        }
        val out = File(args[1])
        out.absoluteFile.parentFile?.mkdirs()
        out.writeText(specFile(library, promptOptions))
        println("openuiExportSpec: ${library.componentNames.size} components" + (if (promptOptions != null) " and prompt options" else "") + " -> ${out.path}")
    }

    private fun load(reference: String): Any? {
        val dot = reference.lastIndexOf('.')
        require(dot > 0) { "openuiExportSpec: \"$reference\" is not <class>.<property>" }
        val className = reference.substring(0, dot)
        val property = reference.substring(dot + 1)
        val cls = try {
            Class.forName(className)
        } catch (e: ClassNotFoundException) {
            throw IllegalArgumentException("openuiExportSpec: class $className not found (a top-level val in AppLibrary.kt lives in AppLibraryKt)", e)
        }
        val getter = "get" + property.replaceFirstChar { it.uppercaseChar() }
        val instance = runCatching { cls.getField("INSTANCE").get(null) }.getOrNull()
        val named = cls.methods.filter { it.name == getter || it.name == property }
        // A companion extension (`OpenUILibrary.Standard`) takes the companion as its one argument.
        val method = named.firstOrNull { it.parameterCount == 0 }
            ?: named.firstOrNull { it.parameterCount == 1 && it.parameterTypes[0] == OpenUILibrary.Companion::class.java }
            ?: throw IllegalArgumentException("openuiExportSpec: $className has no property $property")
        val receiver = if (java.lang.reflect.Modifier.isStatic(method.modifiers)) null else instance
        return if (method.parameterCount == 1) method.invoke(receiver, OpenUILibrary.Companion) else method.invoke(receiver)
    }
}
