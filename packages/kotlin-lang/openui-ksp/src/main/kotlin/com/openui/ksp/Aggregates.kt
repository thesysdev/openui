package com.openui.ksp

import com.google.devtools.ksp.KspExperimental
import com.google.devtools.ksp.isPublic
import com.google.devtools.ksp.processing.Dependencies
import com.google.devtools.ksp.symbol.ClassKind
import com.google.devtools.ksp.symbol.KSClassDeclaration
import com.google.devtools.ksp.symbol.KSDeclaration
import com.google.devtools.ksp.symbol.KSFile
import com.google.devtools.ksp.symbol.KSFunctionDeclaration
import com.google.devtools.ksp.symbol.KSPropertyDeclaration
import com.google.devtools.ksp.symbol.Modifier
import com.google.devtools.ksp.processing.Resolver

// The exported library (`openui { library = ... }`).

/** The JVM reference `<class>.<property>` of a top-level property or one in a top-level object; null with an error. */
internal fun OpenUIProcessor.jvmReference(l: KSPropertyDeclaration, what: String = "the exported library"): String? {
    val pname = l.simpleName.asString()
    val parent = l.parentDeclaration
    return when {
        parent == null -> {
            val file = l.containingFile ?: run { log.error("OpenUI: `$pname` has no source file.", l); return null }
            val jvmName = file.annotations.firstOrNull { it.shortName.asString() == "JvmName" }?.arguments?.firstOrNull()?.value as? String
            val facade = jvmName ?: (file.fileName.removeSuffix(".kt").replaceFirstChar { it.uppercaseChar() } + "Kt")
            (if (file.packageName.asString().isEmpty()) facade else "${file.packageName.asString()}.$facade") + ".$pname"
        }
        parent is KSClassDeclaration && parent.classKind == ClassKind.OBJECT && parent.parentDeclaration == null -> parent.qualifiedName!!.asString() + ".$pname"
        else -> { log.error("OpenUI: $what `$pname` must be top-level or in a top-level object.", l); null }
    }
}

/** Writes `META-INF/openui/exported-library.txt` ([ref], `<class>.<property>`), which the com.openui plugin reads. */
internal fun OpenUIProcessor.writeExported(ref: String, dependencies: Dependencies) {
    exported = ref
    gen.createNewFile(dependencies, "META-INF.openui", "exported-library", "txt")
        .use { it.write("$ref\n".toByteArray()) }
}

/** `openui { library = "AppLibrary" }`: the top-level property (or one in a top-level object) with that name. */
internal fun OpenUIProcessor.libraryFromOption(resolver: Resolver) {
    val name = libraryOption?.takeIf { it.isNotEmpty() } ?: return
    if (exported != null) return
    for (file in resolver.getNewFiles()) {
        val candidates = file.declarations.flatMap { d ->
            when {
                d is KSPropertyDeclaration -> sequenceOf(d)
                d is KSClassDeclaration && d.classKind == ClassKind.OBJECT -> d.declarations.filterIsInstance<KSPropertyDeclaration>()
                else -> emptySequence()
            }
        }
        for (p in candidates) {
            if (p.simpleName.asString() != name && p.qualifiedName?.asString() != name) continue
            val t = p.type.resolve()
            when {
                // Its type names a generated aggregate: written in finish(). The reference is worked out now, while
                // the declaration is valid (KSP2 invalidates it after this round: "PSI has changed since creation").
                t.isError -> pendingLibrary = jvmReference(p)
                t.qn() == "$PKG.OpenUILibrary" -> {
                    jvmReference(p)?.let { writeExported(it, Dependencies(false, *listOfNotNull(p.containingFile).toTypedArray())) }
                    return
                }
                else -> { log.error("OpenUI: `openui { library = \"$name\" }` names `${p.simpleName.asString()}`, which is not a `val` of type OpenUILibrary.", p); return }
            }
        }
    }
}

// The exported prompt options (`openui { promptOptions = ... }`).

/** Writes `META-INF/openui/exported-prompt-options.txt` ([ref], `<class>.<property>`), which the com.openui plugin reads. */
internal fun OpenUIProcessor.writeExportedPromptOptions(ref: String, dependencies: Dependencies) {
    exportedPromptOptions = ref
    gen.createNewFile(dependencies, "META-INF.openui", "exported-prompt-options", "txt")
        .use { it.write("$ref\n".toByteArray()) }
}

/** A file's top-level properties and functions, and those of its top-level objects. */
private fun topLevelOrInObject(file: KSFile): Sequence<KSDeclaration> = file.declarations.flatMap { d ->
    when {
        d is KSPropertyDeclaration || d is KSFunctionDeclaration -> sequenceOf(d)
        d is KSClassDeclaration && d.classKind == ClassKind.OBJECT ->
            d.declarations.filter { it is KSPropertyDeclaration || it is KSFunctionDeclaration }
        else -> emptySequence()
    }
}

private fun KSDeclaration.named(name: String): Boolean = simpleName.asString() == name || qualifiedName?.asString() == name

/**
 * `openui { promptOptions = "AppPromptOptions" }`: the `val` of that name, top-level in any file of the module
 * or in a top-level object; with a qualified name (`com.openui.intelligentui.IntelligentUIPromptOptions`), also
 * a public one of a dependency. Each mistake is a build error naming the fix; a name found nowhere is one in
 * [finishPromptOptions].
 */
@OptIn(KspExperimental::class)
internal fun OpenUIProcessor.promptOptionsFromOption(resolver: Resolver) {
    val name = promptOptionsOption?.takeIf { it.isNotEmpty() } ?: return
    if (exportedPromptOptions != null) return
    val option = "`openui { promptOptions = \"$name\" }`"
    val type = "$PKG.OpenUIPromptOptions"
    if (!promptOptionsLookedUp) {
        promptOptionsLookedUp = true
        // An incremental build passes only the files to reprocess. The file that declares the options is always
        // one: its reference is written as an aggregating output (below), which any change invalidates.
        promptOptionsDeclared = resolver.getAllFiles().any { f -> topLevelOrInObject(f).any { it.named(name) } }
        if (!promptOptionsDeclared && '.' in name) {
            val p = resolver.getPropertyDeclarationByName(resolver.getKSNameFromString(name), includeTopLevel = true)
            if (p != null && p.containingFile == null) {
                promptOptionsDeclared = true
                val t = p.type.resolve()
                when {
                    !p.isPublic() -> log.error("OpenUI: $option names `$name`, which is not public; another module's prompt options must be public.")
                    t.qn() != type -> log.error("OpenUI: $option names `$name`, which is a `${t.qn()}`, not an OpenUIPromptOptions.")
                    else -> writeExportedPromptOptions(resolver.getOwnerJvmClassName(p)!!.replace('/', '.') + "." + p.simpleName.asString(), Dependencies(true))
                }
                return
            }
        }
    }
    for (file in resolver.getNewFiles()) {
        for (d in topLevelOrInObject(file)) {
            if (!d.named(name)) continue
            val inObject = d.parentDeclaration != null
            when {
                d is KSFunctionDeclaration -> log.error("OpenUI: $option names the function `${d.simpleName.asString()}`; declare a `val ${d.simpleName.asString()} = OpenUIPromptOptions(...)` instead.", d)
                Modifier.PRIVATE in d.modifiers -> log.error("OpenUI: $option names `${d.simpleName.asString()}`, which is private; openuiExportSpec reads it from outside its file: make it internal or public.", d)
                // An internal member's JVM getter has a mangled name (`get<Name>$<module>`), which openuiExportSpec cannot look up.
                inObject && Modifier.INTERNAL in d.modifiers -> log.error("OpenUI: $option names `${d.simpleName.asString()}`, an internal `val` of an object; make it public (or move it to the top level).", d)
                d is KSPropertyDeclaration -> {
                    val t = d.type.resolve()
                    when {
                        // Its type names a generated declaration: written in finish(), with the reference worked out now.
                        t.isError -> pendingPromptOptions = jvmReference(d, "the prompt options")
                        // Aggregating: after any change the file is reprocessed, so a name found nowhere is really missing.
                        t.qn() == type -> jvmReference(d, "the prompt options")?.let {
                            writeExportedPromptOptions(it, Dependencies(true, *listOfNotNull(d.containingFile).toTypedArray()))
                        }
                        else -> log.error("OpenUI: $option names `${d.simpleName.asString()}`, which is a `${t.qn()}`, not an OpenUIPromptOptions.", d)
                    }
                }
            }
            return
        }
    }
}

/** At the end: writes prompt options whose type resolved late, and reports a name found nowhere. */
internal fun OpenUIProcessor.finishPromptOptions() {
    val name = promptOptionsOption?.takeIf { it.isNotEmpty() } ?: return
    val option = "`openui { promptOptions = \"$name\" }`"
    if (libraryOption.isNullOrEmpty()) {
        log.error("OpenUI: $option needs the library they go with: `openui { library = \"AppLibrary\"; promptOptions = \"$name\" }`.")
        return
    }
    if (exportedPromptOptions != null) return
    pendingPromptOptions?.let { writeExportedPromptOptions(it, Dependencies(true)); return }
    // A test compilation sees the option too, with the prompt options in main.
    if (promptOptionsDeclared || compilation != "main") return
    log.error("OpenUI: $option: this module has no `val $name: OpenUIPromptOptions` (top-level in any file, or in a top-level object)" +
        if ('.' in name) ", and no dependency has a public one of that name." else "; for a dependency's, give its full name, e.g. `com.openui.intelligentui.IntelligentUIPromptOptions`.")
}
