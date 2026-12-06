package com.openui.compose

import com.openui.lang.OpenUIInternalApi
import java.io.File

/**
 * Build-time tool behind the Gradle task `openuiExportSpec` (the io.github.thesysdev.openui plugin): writes
 * a library's LibrarySpec JSON ([OpenUILibrary.specJson]) to a file, for the backend that builds the
 * system prompt from it (lang-core `generateSystemPrompt`, or the openui CLI).
 *
 * Arguments: `<class>.<property> <output file>`, where the property is a top-level `val` (class
 * `<File>Kt`, e.g. `com.example.AppLibraryKt.AppLibrary`), a `val` of an `object`
 * (`com.example.Libraries.App`), a function without arguments of either, or an extension property
 * on [OpenUILibrary.Companion] (`com.example.components.StandardLibraryKt.Standard`) giving an
 * [OpenUILibrary]. The OpenUI Gradle plugin passes the module's exported library (`openui { library = "AppLibrary" }`). Not used at runtime.
 */
@OpenUIInternalApi
public object OpenUISpecExport {
    @JvmStatic
    public fun main(args: Array<String>) {
        require(args.size == 2) { "usage: OpenUISpecExport <class>.<property> <output file>" }
        val library = load(args[0])
        val out = File(args[1])
        out.absoluteFile.parentFile?.mkdirs()
        out.writeText(library.specJson + "\n")
        println("openuiExportSpec: ${library.componentNames.size} components -> ${out.path}")
    }

    private fun load(reference: String): OpenUILibrary {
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
        val value = if (method.parameterCount == 1) method.invoke(receiver, OpenUILibrary.Companion) else method.invoke(receiver)
        return value as? OpenUILibrary
            ?: throw IllegalArgumentException("openuiExportSpec: $reference is not an OpenUILibrary (${value?.javaClass?.name})")
    }
}
