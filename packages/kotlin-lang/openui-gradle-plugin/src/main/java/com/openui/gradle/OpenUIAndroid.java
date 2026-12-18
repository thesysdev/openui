package com.openui.gradle;

import com.android.build.api.artifact.ScopedArtifact;
import com.android.build.api.variant.AndroidComponentsExtension;
import com.android.build.api.variant.ScopedArtifacts;
import com.android.build.api.variant.Variant;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;
import org.gradle.api.GradleException;
import org.gradle.api.Project;
import org.gradle.api.attributes.Attribute;
import org.gradle.api.tasks.TaskProvider;

/**
 * The Android part of {@link OpenUIPlugin}, applied with the Android Gradle plugin: {@code openuiExportSpec}
 * runs one variant's classes. A class of its own, so the plugin loads in builds without the Android
 * Gradle plugin on the classpath.
 */
final class OpenUIAndroid {
    private OpenUIAndroid() {}

    static void configure(Project project, OpenUIExtension ext) {
        @SuppressWarnings({"rawtypes", "unchecked"})
        AndroidComponentsExtension components = project.getExtensions().getByType(AndroidComponentsExtension.class);
        AtomicBoolean registered = new AtomicBoolean(false);
        List<String> seen = new ArrayList<>();
        components.onVariants(components.selector().all(), (org.gradle.api.Action<Variant>) variant -> {
            seen.add(variant.getName());
            String wanted = OpenUIPlugin.variant(project, ext);
            boolean pick = wanted != null ? wanted.equals(variant.getName()) : "debug".equals(variant.getBuildType());
            if (!pick || !registered.compareAndSet(false, true)) return;
            TaskProvider<OpenUIExportSpecTask> task = project.getTasks().register(OpenUIPlugin.TASK, OpenUIExportSpecTask.class, t -> {
                OpenUIPlugin.describe(t);
                t.getVariantName().set(variant.getName());
                t.getClasspath().from(variant.getRuntimeConfiguration().getIncoming().artifactView(v -> {
                    v.getAttributes().attribute(Attribute.of("artifactType", String.class), "android-classes-jar");
                    v.lenient(true);
                }).getFiles());
                t.getKspResources().set(project.getLayout().getBuildDirectory().dir("generated/ksp/" + variant.getName() + "/resources"));
                t.getSpecFile().set(OpenUIPlugin.specFile(project, ext));
                t.getPromptOptions().set(ext.getPromptOptions());
            });
            variant.getArtifacts().forScope(ScopedArtifacts.Scope.PROJECT).use(task)
                .toGet(ScopedArtifact.CLASSES.INSTANCE, OpenUIExportSpecTask::getClassJars, OpenUIExportSpecTask::getClassDirs);
        });
        project.afterEvaluate(pr -> pr.getGradle().projectsEvaluated(g -> {
            if (registered.get()) return;
            project.getTasks().register(OpenUIPlugin.TASK, t -> {
                t.setGroup("openui");
                String wanted = OpenUIPlugin.variant(project, ext);
                t.doFirst(x -> {
                    throw new GradleException("openuiExportSpec: " + (wanted != null ? "no variant \"" + wanted + "\"" : "no debug variant")
                        + ". Set openui { variant = \"...\" } to one of: " + String.join(", ", seen));
                });
            });
        }));
    }
}
