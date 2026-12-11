package com.openui.gradle;

import com.google.devtools.ksp.gradle.KspAATask;
import com.google.devtools.ksp.gradle.KspExtension;
import org.gradle.api.GradleException;
import org.gradle.api.Plugin;
import org.gradle.api.Project;
import org.gradle.api.file.Directory;
import org.gradle.api.file.RegularFile;
import org.gradle.api.provider.Provider;

/**
 * {@code plugins { id("com.openui") }}:
 * <ul>
 *   <li>adds the runtime, {@code com.openui:openui-compose:<this plugin's version>} (the group and version it was
 *   built with, {@link OpenUIBuildInfo}), to {@code implementation};</li>
 *   <li>applies KSP ({@code com.google.devtools.ksp}) unless the module applies it itself (then the
 *   app's KSP version is used), and adds the processor {@code com.openui:openui-ksp:<this plugin's version>}
 *   to {@code ksp} and {@code kspTest}, with the Kotlin lexer it needs at the app's Kotlin version;</li>
 *   <li>names the module object openui-ksp generates ({@code AppOpenUI} for {@code :app}, or
 *   {@code openui { moduleName = "Flights" }} for {@code FlightsOpenUI}; a test compilation's is
 *   {@code AppTestOpenUI}), telling each KSP task which compilation it runs for;</li>
 *   <li>registers {@code openuiExportSpec}, which writes the spec of the module's
 *   library ({@code openui { library = "AppLibrary" }}), with its prompt options when named
 *   ({@code promptOptions = "AppPromptOptions"}), from the variant {@code openui { variant = "..." }},
 *   default the first debug variant.</li>
 * </ul>
 * The runtime is an Android library, so the module must be an Android app or library module, and it must
 * also apply the Compose compiler plugin ({@code org.jetbrains.kotlin.plugin.compose}); the build fails with
 * a message saying so when either is missing.
 */
public class OpenUIPlugin implements Plugin<Project> {
    /** The Kotlin version used for the lexer when the Kotlin Gradle plugin's version cannot be read. */
    static final String FALLBACK_KOTLIN = "2.4.21";
    static final String TASK = "openuiExportSpec";
    static final String COMPOSE_PLUGIN = "org.jetbrains.kotlin.plugin.compose";
    /** The Android Gradle plugin ids of the modules the runtime (an Android library) can be added to. */
    static final String[] ANDROID_PLUGINS = {"com.android.application", "com.android.library",
        "com.android.dynamic-feature", "com.android.test", "com.android.kotlin.multiplatform.library"};

    @Override
    public void apply(Project project) {
        OpenUIExtension ext = project.getExtensions().create("openui", OpenUIExtension.class);
        ext.getSpecFile().convention(project.getLayout().getBuildDirectory().file("openui/openui-spec.json"));

        if (!project.getPluginManager().hasPlugin("com.google.devtools.ksp"))
            project.getPluginManager().apply("com.google.devtools.ksp");
        project.getConfigurations().configureEach(c -> {
            if (c.getName().equals("implementation")) {
                c.getDependencies().add(project.getDependencies().create(OpenUIBuildInfo.GROUP + ":openui-compose:" + OpenUIBuildInfo.VERSION));
                return;
            }
            if (!c.getName().equals("ksp") && !c.getName().equals("kspTest")) return;
            c.getDependencies().add(project.getDependencies().create(OpenUIBuildInfo.GROUP + ":openui-ksp:" + OpenUIBuildInfo.VERSION));
            // The processor reads parameter defaults with Kotlin's lexer; it takes the app's Kotlin version.
            c.getDependencies().addLater(project.provider(() ->
                project.getDependencies().create("org.jetbrains.kotlin:kotlin-compiler-embeddable:" + kotlinVersion(project))));
        });

        project.getPluginManager().withPlugin("com.google.devtools.ksp", p -> {
            KspExtension ksp = project.getExtensions().getByType(KspExtension.class);
            // `openui { library = "AppLibrary" }`: the library the processor records for openuiExportSpec.
            ksp.arg("openui.library", ext.getLibrary().orElse(""));
            // `openui { promptOptions = "AppPromptOptions" }`: the prompt options the processor records for openuiExportSpec.
            ksp.arg("openui.promptOptions", ext.getPromptOptions().orElse(""));
            // The module object `<moduleName>OpenUI`: from the Gradle path unless set.
            ksp.arg("openui.moduleName", ext.getModuleName().orElse(project.provider(() -> moduleName(project))));
            // Each KSP task runs for one compilation: main ones (every variant and flavor, KMP common)
            // write `<moduleName>OpenUI`, test ones `<moduleName>TestOpenUI` (androidTest, testFixtures likewise).
            project.getTasks().withType(KspAATask.class).configureEach(t ->
                t.getKspConfig().getProcessorOptions().put("openui.compilation", compilationKind(t.getName())));
        });

        // In its own class: this one must load in builds without the Android Gradle plugin.
        project.getPluginManager().withPlugin("com.android.base", p -> OpenUIAndroid.configure(project, ext));

        // The runtime is an Android library (an AAR): in a non-Android module its dependency fails to
        // resolve later with a variant mismatch that does not name the cause. OpenUI components are
        // composables: without the Compose compiler the module fails later with errors that do not name it.
        project.afterEvaluate(pr -> {
            boolean android = false;
            for (String id : ANDROID_PLUGINS) android |= pr.getPluginManager().hasPlugin(id);
            if (!android)
                throw new GradleException("OpenUI's Compose runtime is an Android library; apply " + OpenUIBuildInfo.PLUGIN_ID + " to an Android app or library module ("
                    + pr.getPath() + " applies no Android Gradle plugin).");
            if (!pr.getPluginManager().hasPlugin(COMPOSE_PLUGIN))
                throw new GradleException("The " + OpenUIBuildInfo.PLUGIN_ID + " plugin needs the Compose compiler plugin in " + pr.getPath()
                    + ": add id(\"" + COMPOSE_PLUGIN + "\") to its plugins { } block, at your Kotlin version.");
        });
    }

    /**
     * The spec file: {@code -Popenui.specFile=backend/openui-spec.json} (from the root project) wins over
     * {@code openui { specFile = ... }}, which wins over build/openui/openui-spec.json.
     */
    static Provider<RegularFile> specFile(Project project, OpenUIExtension ext) {
        Directory root = project.getRootProject().getLayout().getProjectDirectory();
        return project.getProviders().gradleProperty("openui.specFile").map(root::file).orElse(ext.getSpecFile());
    }

    /** The Android variant: {@code -Popenui.variant=paidRelease} wins over {@code openui { variant = ... }}. */
    static String variant(Project project, OpenUIExtension ext) {
        String cli = project.getProviders().gradleProperty("openui.variant").getOrNull();
        return cli != null ? cli : ext.getVariant().getOrNull();
    }

    static void describe(OpenUIExportSpecTask t) {
        t.setGroup("openui");
        t.setDescription("Writes the OpenUI LibrarySpec JSON of the module's exported library, openui { library = ... } (for the backend's prompt)");
        // A module without an exported library fails only when it is the one export of the build;
        // next to other modules' exports (`./gradlew openuiExportSpec`) it is skipped.
        org.gradle.api.execution.TaskExecutionGraph graph = t.getProject().getGradle().getTaskGraph();
        t.getFailWithoutLibrary().set(t.getProject().provider(() ->
            graph.getAllTasks().stream().filter(o -> o.getName().equals(TASK)).count() <= 1));
    }

    /**
     * The default module name: the project path in PascalCase ({@code :app} is {@code App},
     * {@code :feature:flights} is {@code FeatureFlights}), the root project's name for the root; unique in a build.
     */
    static String moduleName(Project project) {
        String path = project.getPath().equals(":") ? project.getName() : project.getPath();
        StringBuilder sb = new StringBuilder();
        boolean upper = true;
        for (char c : path.toCharArray()) {
            if (!Character.isLetterOrDigit(c)) { upper = true; continue; }
            sb.append(upper ? Character.toUpperCase(c) : c);
            upper = false;
        }
        if (sb.length() == 0 || Character.isDigit(sb.charAt(0))) sb.insert(0, "Module");
        return sb.toString();
    }

    /**
     * What the KSP task {@code name} compiles, from the compilation in its name ({@code ksp<Compilation>Kotlin<Target>}):
     * {@code androidTest} ({@code kspDebugAndroidTestKotlin}), {@code testFixtures}, {@code test}
     * ({@code kspTestKotlin}, {@code kspDebugUnitTestKotlin}, {@code kspTestKotlinJvm}), else {@code main}
     * ({@code kspKotlin}, {@code kspDebugKotlin}, {@code kspPaidReleaseKotlin}, {@code kspCommonMainKotlinMetadata}).
     */
    static String compilationKind(String name) {
        String rest = name.startsWith("ksp") ? name.substring(3) : name;
        int kotlin = rest.indexOf("Kotlin");
        String compilation = kotlin >= 0 ? rest.substring(0, kotlin) : rest;
        if (compilation.endsWith("AndroidTest")) return "androidTest";
        if (compilation.endsWith("TestFixtures")) return "testFixtures";
        if (compilation.endsWith("Test")) return "test";
        return "main";
    }

    /** The Kotlin Gradle plugin's version in this build (KGP's getKotlinPluginVersion), or [FALLBACK_KOTLIN]. */
    static String kotlinVersion(Project project) {
        try {
            Class<?> c = Class.forName("org.jetbrains.kotlin.gradle.plugin.KotlinPluginWrapperKt", true, project.getBuildscript().getClassLoader());
            return (String) c.getMethod("getKotlinPluginVersion", Project.class).invoke(null, project);
        } catch (Throwable e) {
            try {
                Class<?> c = Class.forName("org.jetbrains.kotlin.gradle.plugin.KotlinPluginWrapperKt");
                return (String) c.getMethod("getKotlinPluginVersion", Project.class).invoke(null, project);
            } catch (Throwable e2) {
                return FALLBACK_KOTLIN;
            }
        }
    }
}
