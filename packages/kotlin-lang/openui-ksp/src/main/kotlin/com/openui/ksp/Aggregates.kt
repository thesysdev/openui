package com.openui.ksp

import com.google.devtools.ksp.processing.Dependencies
import com.google.devtools.ksp.symbol.ClassKind
import com.google.devtools.ksp.symbol.KSClassDeclaration
import com.google.devtools.ksp.symbol.KSPropertyDeclaration
import com.google.devtools.ksp.processing.Resolver

// The exported library (`openui { library = ... }`).

/** The JVM reference `<class>.<property>` of a top-level property or one in a top-level object; null with an error. */
internal fun OpenUIProcessor.jvmReference(l: KSPropertyDeclaration): String? {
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
        else -> { log.error("OpenUI: the exported library `$pname` must be top-level or in a top-level object.", l); null }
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
    // Another declaration may share the name (`OpenUIPromptOptions.IntelligentUI` next to
    // `OpenUILibrary.IntelligentUI`): it is skipped, and reported only when no library has the name.
    var other: KSPropertyDeclaration? = null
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
                else -> other = other ?: p
            }
        }
    }
    if (pendingLibrary == null) other?.let {
        log.error("OpenUI: `openui { library = \"$name\" }` names `${it.simpleName.asString()}`, which is not a `val` of type OpenUILibrary.", it)
    }
}
