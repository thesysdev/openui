package com.openui.gradle;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.List;
import javax.inject.Inject;
import org.gradle.api.DefaultTask;
import org.gradle.api.GradleException;
import org.gradle.api.file.ConfigurableFileCollection;
import org.gradle.api.file.Directory;
import org.gradle.api.file.DirectoryProperty;
import org.gradle.api.file.RegularFile;
import org.gradle.api.file.RegularFileProperty;
import org.gradle.api.provider.ListProperty;
import org.gradle.api.tasks.CacheableTask;
import org.gradle.api.tasks.Classpath;
import org.gradle.api.tasks.InputFiles;
import org.gradle.api.tasks.Internal;
import org.gradle.api.tasks.OutputFile;
import org.gradle.api.tasks.PathSensitive;
import org.gradle.api.tasks.PathSensitivity;
import org.gradle.api.tasks.TaskAction;
import org.gradle.process.ExecOperations;

/**
 * Writes the LibrarySpec JSON of the module's exported library ({@code openui { library = "AppLibrary" }}): runs
 * {@code com.openui.compose.OpenUISpecExport} on the JVM with the module's classes (building a library
 * never touches Android or Compose UI). The processor records the library in
 * {@code META-INF/openui/exported-library.txt} under the KSP resources folder, and the prompt options
 * ({@code openui { promptOptions = "AppPromptOptions" }}), when named, in {@code exported-prompt-options.txt}.
 *
 * <p>Cacheable: the spec is a pure function of the classpath, the KSP resources and the inputs below.
 */
@CacheableTask
public abstract class OpenUIExportSpecTask extends DefaultTask {
    /** Runtime classpath: the variant's dependencies. */
    @Classpath
    public abstract ConfigurableFileCollection getClasspath();

    /** Android: the variant's project classes (AGP ScopedArtifact.CLASSES), jars and folders. */
    @Classpath
    public abstract ListProperty<RegularFile> getClassJars();

    @Classpath
    public abstract ListProperty<Directory> getClassDirs();

    /** The KSP resources folder of the source set or variant. */
    @InputFiles
    @PathSensitive(PathSensitivity.RELATIVE)
    public abstract DirectoryProperty getKspResources();

    @OutputFile
    public abstract RegularFileProperty getSpecFile();

    @Inject
    protected abstract ExecOperations getExec();

    /** The Android variant, for messages. */
    @Internal
    public abstract org.gradle.api.provider.Property<String> getVariantName();

    /**
     * False when other modules' openuiExportSpec run in the same build (`./gradlew openuiExportSpec`
     * in a multi-module app): a module without an exported library is then skipped, not an error.
     * An input, so a skipped run is not up to date when the task later runs alone.
     */
    @org.gradle.api.tasks.Input
    @org.gradle.api.tasks.Optional
    public abstract org.gradle.api.provider.Property<Boolean> getFailWithoutLibrary();

    /**
     * {@code openui { promptOptions = ... }} as written: the processor records where they are; without its
     * record the task fails instead of writing a spec that silently lacks them.
     */
    @org.gradle.api.tasks.Input
    @org.gradle.api.tasks.Optional
    public abstract org.gradle.api.provider.Property<String> getPromptOptions();

    @TaskAction
    public void export() throws Exception {
        File marker = getKspResources().file("META-INF/openui/exported-library.txt").get().getAsFile();
        if (!marker.isFile() && !getFailWithoutLibrary().getOrElse(true)) {
            getLogger().info("openuiExportSpec: {} has no exported library (no openui { library = ... }); skipped.", getPath());
            return;
        }
        if (!marker.isFile())
            throw new GradleException("openuiExportSpec" + getVariantName().map(v -> " (variant " + v + ")").getOrElse("") + ": no exported library. Name it in build.gradle.kts: `openui { library = \"AppLibrary\" }` for `val AppLibrary = OpenUILibrary(root = ..., components = listOf(...))`.");
        String reference = Files.readString(marker.toPath(), StandardCharsets.UTF_8).trim();
        String out = getSpecFile().get().getAsFile().getAbsolutePath();
        // The prompt options the processor found (it fails the build for a name it cannot find).
        File options = getKspResources().file("META-INF/openui/exported-prompt-options.txt").get().getAsFile();
        String promptOptions = options.isFile() ? Files.readString(options.toPath(), StandardCharsets.UTF_8).trim() : null;
        if (promptOptions == null && getPromptOptions().isPresent() && !getPromptOptions().get().isEmpty()) {
            String name = getPromptOptions().get();
            throw new GradleException("openuiExportSpec" + getVariantName().map(v -> " (variant " + v + ")").getOrElse("") + ": no prompt options `" + name
                + "`. `openui { promptOptions = \"" + name + "\" }` names a `val " + name + ": OpenUIPromptOptions` of this module (top-level in any file, or in a"
                + " top-level object), or a dependency's by its full name, e.g. \"com.openui.intelligentui.IntelligentUIPromptOptions\".");
        }
        getExec().javaexec(spec -> {
            spec.classpath(getClasspath());
            for (RegularFile f : getClassJars().get()) spec.classpath(f.getAsFile());
            for (Directory d : getClassDirs().get()) spec.classpath(d.getAsFile());
            spec.getMainClass().set("com.openui.compose.OpenUISpecExport");
            spec.args(promptOptions != null ? List.of(reference, out, promptOptions) : List.of(reference, out));
        });
    }
}
