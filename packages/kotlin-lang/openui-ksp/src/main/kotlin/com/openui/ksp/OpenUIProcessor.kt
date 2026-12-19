package com.openui.ksp

import com.google.devtools.ksp.processing.CodeGenerator
import com.google.devtools.ksp.processing.Dependencies
import com.google.devtools.ksp.processing.KSPLogger
import com.google.devtools.ksp.processing.Resolver
import com.google.devtools.ksp.processing.SymbolProcessor
import com.google.devtools.ksp.processing.SymbolProcessorEnvironment
import com.google.devtools.ksp.processing.SymbolProcessorProvider
import com.google.devtools.ksp.symbol.FileLocation
import com.google.devtools.ksp.symbol.KSAnnotated
import com.google.devtools.ksp.symbol.KSAnnotation
import com.google.devtools.ksp.symbol.KSClassDeclaration
import com.google.devtools.ksp.symbol.KSDeclaration
import com.google.devtools.ksp.symbol.KSFile
import com.google.devtools.ksp.symbol.KSFunctionDeclaration
import com.google.devtools.ksp.symbol.KSNode
import com.google.devtools.ksp.symbol.KSType
import com.google.devtools.ksp.symbol.KSTypeAlias
import com.google.devtools.ksp.symbol.Modifier
import java.io.File

/** Registered through META-INF/services; KSP creates one processor per compilation. */
public class OpenUIProcessorProvider : SymbolProcessorProvider {
    override fun create(environment: SymbolProcessorEnvironment): SymbolProcessor = OpenUIProcessor(
        environment.codeGenerator, environment.logger, environment.options["openui.library"], environment.options["openui.moduleName"],
        environment.options["openui.compilation"], environment.options["openui.promptOptions"],
    )
}

internal const val PKG = "com.openui.compose"
internal const val ANN = "com.openui.annotations"
internal const val COMPONENT = "$ANN.OpenUIComponent"
internal const val ACTION = "$ANN.OpenUIAction"
internal const val FUNCTION = "$ANN.OpenUIFunction"
internal const val TOOL = "$ANN.OpenUITool"
internal const val RETURNS = "$ANN.OpenUITool.Returns"
internal const val COMPONENT_NAME = "$ANN.OpenUIComponentName"
internal const val MODEL = "$ANN.OpenUIModel"
internal const val NAME = "$ANN.OpenUIName"
internal val IDENTIFIER = Regex("^[A-Za-z_][A-Za-z0-9_]*$")
internal const val IMMUTABLE_LIST = "kotlinx.collections.immutable.ImmutableList"
internal const val IMMUTABLE_MAP = "kotlinx.collections.immutable.ImmutableMap"

/** lang-core's built-in calls and reserved names: a function or action cannot take one. */
internal val BUILTIN_CALLS: Set<String> = setOf(
    "Count", "First", "Last", "Sum", "Avg", "Min", "Max", "Sort", "Filter", "Round", "Abs", "Floor", "Ceil", "Each",
    "Run", "ToAssistant", "OpenUrl", "Set", "Reset", "Action", "Query", "Mutation",
)

/** Every supported parameter type, for the diagnostics. */
internal const val SUPPORTED = "OpenUI props support String, Boolean, Int, Long, Float, Double, enums, lists, " +
    "Map<String, T>, ImmutableList and ImmutableMap (kotlinx.collections.immutable), data classes (objects), sealed interfaces (unions), components (`<Name>Component`), " +
    "OpenUIRules, OpenUIValue (any value), children of any type (OpenUIChildren, OpenUIChild), " +
    "actions (`OpenUIActionPlan?`), two-way values (`OpenUIBinding<T>`) and `modifier: Modifier`"

/** A declaration's KDoc: the summary is the description, `@param x text` the prop's. */
internal class Doc(val summary: String, val params: Map<String, String>)

/**
 * Generates, per `@OpenUIComponent` composable, the class `<Name>Component` (one drawn instance; its
 * companion object is the `OpenUIComponentDefinition`, :openui-compose's internal component representation); per
 * `@OpenUIFunction` function `<Name>Function`; per `@OpenUIAction` class `<Name>Action`; per
 * `@OpenUITool` class `<Name>Tool`.
 * Errors are reported at the declaration or parameter they are about, with the fix. Declarations whose
 * types are generated (a `<Name>Component`) or not resolvable yet wait for the next round.
 */
public class OpenUIProcessor(
    internal val gen: CodeGenerator,
    internal val log: KSPLogger,
    /** KSP option `openui.library` (Gradle `openui { library = "AppLibrary" }`): the library `openuiExportSpec` writes. */
    internal val libraryOption: String? = null,
    /**
     * KSP option `openui.moduleName` (set by the com.openui plugin from the Gradle module, `openui {
     * moduleName = ... }`): the module object listing everything annotated is `<moduleName>OpenUI`
     * (`<moduleName><Compilation>OpenUI` for a test compilation). Without it no module object is written.
     */
    internal val moduleName: String? = null,
    /**
     * KSP option `openui.compilation`, which the com.openui plugin sets on each KSP task from the
     * compilation it runs for: `main` for every main compilation (each Android variant and flavor, KMP
     * common and platform main), `test` for unit tests (`test`, `<variant>UnitTest`, KMP `<target>Test`),
     * `androidTest` for instrumented tests, `testFixtures`. Absent means `main`. Never read from the
     * source folders: a compilation's files may sit in several (`src/main`, `src/debug`, `src/paid`).
     */
    internal val compilationOption: String? = null,
    /**
     * KSP option `openui.promptOptions` (Gradle `openui { promptOptions = "AppPromptOptions" }`): the
     * `OpenUIPromptOptions` `openuiExportSpec` writes into the spec. A simple name is a `val` of this
     * module (top-level in any file, or in a top-level object); a qualified one may be a dependency's.
     */
    internal val promptOptionsOption: String? = null,
) : SymbolProcessor {
    internal val sources = HashMap<String, String>()

    /** The `<Name>Action` values this compilation generates. */
    internal val actions = ArrayList<String>()
    /** The tool names of this compilation's `@OpenUITool` classes (each is one tool). */
    internal val toolNames = HashSet<String>()

    /** The qualified names of component functions whose `<Name>Component` class is generated. */
    internal val componentClasses = HashSet<String>()
    internal val componentByQn = HashMap<String, String>()
    /** Component functions whose class could not be generated (reported once). */
    internal val classFailures = HashSet<String>()
    internal val done = HashSet<String>()
    internal val seen = HashMap<String, KSNode>()

    /** Unions whose `invoke()` is generated (qualified names). */
    internal val unionInvokes = HashSet<String>()

    /** The compilation this processor runs for: `main`, `test`, `androidTest`, `testFixtures` ([compilationOption]). */
    internal val compilation: String = compilationOption?.takeIf { it.isNotEmpty() } ?: "main"

    /** What the module object lists: each generated value with where its declaration is (file, line), and its kind. */
    internal val listed = ArrayList<Listed>()

    override fun finish() {
        writeModule()
        finishPromptOptions()
        val lib = libraryOption?.takeIf { it.isNotEmpty() }
        if (lib != null && exported == null) {
            val pending = pendingLibrary
            // Aggregating: the declaration of an earlier round cannot be named as the source here.
            if (pending != null) writeExported(pending, Dependencies(true))
            // A warning: the test compilation (kspTest) sees the option too, with the library in main.
            else if (componentClasses.isNotEmpty() || actions.isNotEmpty() || toolNames.isNotEmpty())
                log.warn("OpenUI: `openui { library = \"$lib\" }`: this compilation has no top-level `val $lib: OpenUILibrary` (or one in a top-level object); openuiExportSpec will find no library.")
        }
    }

    // ---------------------------------------------------------------------------------------------
    // The exported library.

    /** The JVM reference of the exported library once written, and of one whose type resolves only after its round. */
    internal var exported: String? = null
    internal var pendingLibrary: String? = null

    /** The JVM reference of the exported prompt options once written, of ones whose type resolves only after their round, and whether the name was looked up. */
    internal var exportedPromptOptions: String? = null
    internal var pendingPromptOptions: String? = null
    internal var pendingPromptOptionsFile: com.google.devtools.ksp.symbol.KSFile? = null
    internal var promptOptionsDeclared: Boolean = false
    internal var promptOptionsLookedUp: Boolean = false

    // ---------------------------------------------------------------------------------------------
    // Rounds.

    override fun process(resolver: Resolver): List<KSAnnotated> {
        round = resolver
        val deferred = ArrayList<KSAnnotated>()
        libraryFromOption(resolver)
        promptOptionsFromOption(resolver)
        val typed = resolver.getSymbolsWithAnnotation(COMPONENT).toList()
        val actionClasses = resolver.getSymbolsWithAnnotation(ACTION).toList()
        val functionDecls = resolver.getSymbolsWithAnnotation(FUNCTION).toList()
        val toolClasses = resolver.getSymbolsWithAnnotation(TOOL).toList()
        val modelClasses = resolver.getSymbolsWithAnnotation(MODEL).toList()

        // Component classes first: they only need the component's name, and other declarations name them.
        for (f in typed) if (f is KSFunctionDeclaration) generateComponentClass(f)
        // `invoke()` for every union of components declared here, used as a prop or not.
        generateUnionInvokes(resolver)

        fun ready(s: KSAnnotated): Boolean {
            val key = key(s)
            if (key in done) return false
            if (!resolvable(s)) { deferred.add(s); return false }
            done += key
            return true
        }
        for (f in typed) {
            if (!ready(f)) continue
            if (f !is KSFunctionDeclaration) { log.error("OpenUI: @OpenUIComponent goes on a @Composable function. A data class prop type needs no annotation.", f); continue }
            generateComponent(f)
        }
        for (m in modelClasses) {
            if (!ready(m)) continue
            if (m !is KSClassDeclaration) { log.error("OpenUI: @OpenUIModel goes on a data class.", m); continue }
            generateModel(m)
        }
        for (a in actionClasses) {
            if (!ready(a)) continue
            if (a !is KSClassDeclaration) { log.error("OpenUI: @OpenUIAction goes on a data class or an object.", a); continue }
            generateAction(a)
        }
        for (t in toolClasses) {
            if (!ready(t)) continue
            if (t !is KSClassDeclaration) { log.error("OpenUI: @OpenUITool goes on a data class or an object.", t); continue }
            generateTool(t)
        }
        for (f in functionDecls) {
            if (!ready(f)) continue
            if (f !is KSFunctionDeclaration) { log.error("OpenUI: @OpenUIFunction goes on a top-level function.", f); continue }
            generateFunction(f)
        }
        regenerateMissingClasses(resolver)
        return deferred
    }

    /**
     * `<Fn>Component` classes a declaration of this round names but cannot resolve, by simple name with
     * the file that names them ([resolvable] records them).
     */
    private val missing = LinkedHashMap<String, KSFile?>()

    /**
     * Incremental KSP processes only the files an edit affects, and the code generated by an earlier run
     * is not part of its analysis: a declaration that names the `<Fn>Component` of a file the edit did
     * not affect would wait for it forever, and its generated code would be lost. So the class of every
     * such `@OpenUIComponent` function (found by name in the packages the naming file sees) is written
     * again in this run (it needs only the function's parameters as written); the declarations waiting for
     * it are processed in the next round.
     */
    private fun regenerateMissingClasses(resolver: Resolver) {
        if (missing.isEmpty()) return
        val wanted = ArrayList(missing.entries)
        missing.clear()
        for ((simple, file) in wanted) {
            if (!simple.endsWith("Component") || simple.length == "Component".length) continue
            val fn = simple.removeSuffix("Component")
            val packages = LinkedHashSet<String>()
            file?.packageName?.asString()?.let { packages.add(it) }
            for (line in file?.filePath?.let { SourceDefaults.imports(source(it)) } ?: emptyList()) {
                val path = line.removePrefix("import").trim().substringBefore(" as ").trim()
                when {
                    path.endsWith(".*") -> packages.add(path.removeSuffix(".*"))
                    path.substringAfterLast('.') == simple -> packages.add(path.substringBeforeLast('.', ""))
                }
            }
            for (pkg in packages) {
                val qn = if (pkg.isEmpty()) fn else "$pkg.$fn"
                val decl = resolver.getFunctionDeclarationsByName(resolver.getKSNameFromString(qn), includeTopLevel = true)
                    .firstOrNull { annotation(it, COMPONENT) != null } ?: continue
                generateComponentClass(decl)
                break
            }
        }
    }

    internal fun key(s: KSAnnotated): String = when (s) {
        is KSDeclaration -> (s.qualifiedName?.asString() ?: s.simpleName.asString()) + "@" + ((s.location as? FileLocation)?.let { "${it.filePath}:${it.lineNumber}" } ?: "")
        else -> s.toString()
    }

    /** False while a type the declaration uses (at any depth: objects, unions, list items) is not resolvable yet. */
    internal fun resolvable(s: KSAnnotated): Boolean {
        val visited = HashSet<String>()
        // Every type is checked (no short cut), so every missing `<Fn>Component` is recorded at once.
        fun ok(t: KSType, depth: Int, file: KSFile?): Boolean {
            if (t.isError) {
                val name = t.declaration.simpleName.asString().takeUnless { it.isEmpty() || it.startsWith("<") }
                    ?: Regex("<ERROR TYPE: ([^>]+)>").find(t.toString())?.groupValues?.get(1)?.substringAfterLast('.')
                if (name != null && !missing.containsKey(name)) missing[name] = file
                return false
            }
            if (depth > 16) return true
            if (!t.arguments.mapNotNull { it.type?.resolve() }.map { ok(it, depth + 1, file) }.all { it }) return false
            val d = t.declaration.unalias() as? KSClassDeclaration ?: return true
            val qn = d.qualifiedName?.asString() ?: return true
            if (qn.startsWith("kotlin.") || qn.startsWith("com.openui.compose.") || qn.startsWith("com.openui.lang.") || !visited.add(qn)) return true
            val inner = ArrayList<KSType>()
            if (Modifier.DATA in d.modifiers || Modifier.VALUE in d.modifiers || Modifier.INLINE in d.modifiers)
                d.primaryConstructor?.parameters?.forEach { inner.add(it.type.resolve()) }
            if (Modifier.SEALED in d.modifiers) for (sub in d.getSealedSubclasses())
                sub.primaryConstructor?.parameters?.forEach { inner.add(it.type.resolve()) }
            return inner.map { ok(it, depth + 1, d.containingFile ?: file) }.all { it }
        }
        fun all(types: List<KSType>, depth: Int, file: KSFile?): Boolean = types.map { ok(it, depth, file) }.all { it }
        val file = (s as? KSDeclaration)?.containingFile
        return when (s) {
            is KSFunctionDeclaration -> all(s.parameters.map { it.type.resolve() } + listOfNotNull(s.returnType?.resolve()), 0, file)
            is KSClassDeclaration -> all(s.primaryConstructor?.parameters?.map { it.type.resolve() } ?: emptyList(), 0, file) &&
                s.superTypes.all { st -> st.resolve().let { r -> !r.isError && all(r.arguments.mapNotNull { it.type?.resolve() }, 0, file) } }
            else -> true
        }
    }

    /** The resolver of the round being processed, for [nameTaken]. */
    private var round: Resolver? = null

    /**
     * True (an error is reported at [at]) when this compilation's own source already declares [simple], the
     * top-level name [owner] generates, in [pkg]: Kotlin would report the clash as conflicting declarations
     * inside the generated file. A top-level class, object, interface or property of the name clashes,
     * whichever kind the generated declaration is. A declaration of another module never clashes, and code
     * generated by openui-ksp is not the user's.
     */
    internal fun nameTaken(pkg: String, simple: String, owner: String, at: KSNode): Boolean {
        val r = round ?: return false
        val qn = r.getKSNameFromString(if (pkg.isEmpty()) simple else "$pkg.$simple")
        val existing = listOfNotNull(r.getClassDeclarationByName(qn), r.getPropertyDeclarationByName(qn, includeTopLevel = true))
            .firstOrNull { d -> d.containingFile?.let { !source(it.filePath).startsWith("// Generated by openui-ksp") } == true } ?: return false
        val file = existing.containingFile ?: return false
        val where = (existing.location as? FileLocation)?.let { "${file.fileName}:${it.lineNumber}" } ?: file.fileName
        log.error("OpenUI: $owner generates `$simple`, which $where already declares in ${if (pkg.isEmpty()) "the default package" else "package `$pkg`"}; " +
            "rename that declaration or ${owner.substringAfter(' ')}.", at)
        return true
    }

    internal fun claim(name: String, at: KSNode): Boolean {
        if (seen.containsKey(name) || typeNames.containsKey(name)) { log.error("OpenUI: two declarations generate \"$name\"; rename one or set its @OpenUIName.", at); return false }
        seen[name] = at
        return true
    }

    // ---------------------------------------------------------------------------------------------
    // Small helpers.

    internal fun KSDeclaration.unalias(): KSDeclaration {
        var d: KSDeclaration = this
        var n = 0
        while (d is KSTypeAlias && n++ < 16) d = d.type.resolve().declaration
        return d
    }

    internal fun KSType.qn(): String? = declaration.unalias().qualifiedName?.asString()

    internal fun annotation(d: KSAnnotated, fqn: String): KSAnnotation? = d.annotations.firstOrNull { it.annotationType.resolve().qn() == fqn }

    /** Declarations whose `@OpenUIName` was reported bad (once each). */
    internal val badNames = HashSet<String>()

    /** Types named with `@OpenUIName`: name -> qualified name. */
    internal val typeNames = HashMap<String, String>()

    /**
     * [d]'s `@OpenUIName` value, or null without one. A bad one (empty, or not an identifier when
     * [identifier]) is reported once at [d] and read as absent.
     */
    internal fun openUIName(d: KSAnnotated, what: String, identifier: Boolean = true): String? {
        val v = annotation(d, NAME)?.arguments?.firstOrNull()?.value as? String ?: return null
        val ok = if (identifier) IDENTIFIER.matches(v) else v.isNotEmpty()
        if (!ok) {
            if (badNames.add(key(d))) log.error("OpenUI: @OpenUIName(\"$v\") on $what: " +
                (if (identifier) "a name is an identifier (a letter or `_`, then letters, digits or `_`)." else "a name is not empty."), d)
            return null
        }
        return v
    }

    internal fun visibility(d: KSDeclaration): String? = when {
        Modifier.PRIVATE in d.modifiers -> null
        Modifier.INTERNAL in d.modifiers -> "internal"
        else -> "public"
    }

    internal fun source(path: String): String = sources.getOrPut(path) { runCatching { File(path).readText() }.getOrDefault("") }

    internal fun write(pkg: String, fileName: String, files: List<KSFile>, body: String) {
        val header = "// Generated by openui-ksp. Do not edit: change the annotated declaration instead.\n" +
            "@file:Suppress(\"RedundantVisibilityModifier\", \"UNUSED_ANONYMOUS_PARAMETER\", \"USELESS_ELVIS\", \"RemoveExplicitTypeArguments\", \"UNCHECKED_CAST\", \"FunctionName\", \"LocalVariableName\", \"NAME_SHADOWING\")\n" +
            "@file:OptIn(com.openui.lang.OpenUIInternalApi::class)\n" +
            (if (pkg.isEmpty()) "" else "package $pkg\n") + "\n" + IMPORTS + "\n"
        gen.createNewFile(Dependencies(false, *files.distinct().toTypedArray()), pkg, fileName).use { it.write((header + body).toByteArray()) }
    }

    // ---------------------------------------------------------------------------------------------
    // KDoc: the summary is the description, `@param x text` the prop's.


    internal fun doc(d: KSDeclaration): Doc {
        val raw = d.docString ?: return Doc("", emptyMap())
        val lines = raw.lines().map { it.trim().removePrefix("*").trim() }
        val summary = ArrayList<String>()
        val params = LinkedHashMap<String, StringBuilder>()
        var current: StringBuilder? = null
        // The summary paragraph, as iOS Docs.summary: up to the first blank line, the first `- ` line
        // (a list, as Swift's `- Parameter` fields) or the first KDoc tag (`@param`, Swift's `- Parameter`).
        var summaryDone = false
        for (l in lines) {
            if (l.startsWith("@")) {
                summaryDone = true
                val m = Regex("^@(param|property)\\s+(\\w+)\\s*(.*)$").find(l)
                current = if (m != null) StringBuilder(m.groupValues[3]).also { params[m.groupValues[2]] = it } else null
                continue
            }
            if (!summaryDone) {
                if (l.isEmpty()) { if (summary.isNotEmpty()) summaryDone = true }
                else if (l.startsWith("- ")) summaryDone = true
                else summary.add(l)
            }
            else if (l.isEmpty() || l.startsWith("- ")) current = null   // a tag's text is its first paragraph, by the same rule
            else current?.let { if (it.isNotEmpty()) it.append(' '); it.append(l) }
        }
        return Doc(summary.joinToString(" "), params.mapValues { it.value.toString().trim() })
    }

}

internal const val IMPORTS = """import com.openui.compose.OpenUIActionDefinition
import com.openui.lang.OpenUIArray
import com.openui.compose.OpenUIComponentDefinition
import com.openui.compose.OpenUIComponentContext
import com.openui.lang.OpenUIElement
import com.openui.lang.OpenUIFunctionImpl
import com.openui.compose.OpenUIFunctionDefinition
import com.openui.lang.OpenUIObject
import com.openui.compose.OpenUIProp
import com.openui.compose.OpenUIPropType
import com.openui.compose.OpenUIRules
import com.openui.compose.OpenUIToolDefinition
import com.openui.lang.OpenUIValue
import com.openui.compose.OpenUIChildCursor
import com.openui.compose.LocalOpenUITrigger
import com.openui.compose.OpenUIChild
import com.openui.compose.OpenUIComponentBody
import androidx.compose.runtime.Composable
"""
