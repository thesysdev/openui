package com.openui.gradle;

import org.gradle.api.file.RegularFileProperty;
import org.gradle.api.provider.Property;

/**
 * {@code openui { ... }}, all optional:
 * <ul>
 *   <li>{@code variant}: the Android variant whose classes {@code openuiExportSpec} runs (default: the
 *   first debug variant, e.g. {@code freeDebug});</li>
 *   <li>{@code library}: the name of the module's top-level {@code val ...: OpenUILibrary} {@code openuiExportSpec}
 *   writes ({@code library = "AppLibrary"}; or in a top-level object);</li>
 *   <li>{@code promptOptions}: the name of the {@code val ...: OpenUIPromptOptions} {@code openuiExportSpec} writes
 *   into the spec, as {@code openui generate --spec} does ({@code promptOptions = "AppPromptOptions"}): top-level in
 *   any file of the module or in a top-level object, or a dependency's by its full name
 *   ({@code "com.openui.intelligentui.IntelligentUIPromptOptions"}). A declaration that cannot be exported (another type,
 *   a function, private) fails the build, and a name that is not found fails {@code openuiExportSpec};</li>
 *   <li>{@code moduleName}: the name of the module object openui-ksp generates, {@code <moduleName>OpenUI}
 *   (default: the project path in PascalCase, {@code :feature:flights} gives {@code FeatureFlightsOpenUI});</li>
 *   <li>{@code specFile}: where the spec goes (default build/openui/openui-spec.json;
 *   {@code -Popenui.specFile=...} on the command line).</li>
 * </ul>
 */
public abstract class OpenUIExtension {
    public abstract Property<String> getVariant();

    public abstract Property<String> getLibrary();

    public abstract Property<String> getPromptOptions();

    public abstract RegularFileProperty getSpecFile();

    public abstract Property<String> getModuleName();
}
