// `id("dev.openui")`: adds the runtime and the openui-ksp processor (with KSP), registers `openuiExportSpec`.
// Written in Java so it loads on any Gradle 9 regardless of the Kotlin version Gradle embeds.
plugins {
    `java-gradle-plugin`
    `maven-publish`
}

apply(from = rootDir.resolve("../gradle/openui-coordinates.gradle.kts"))
description = "The dev.openui Gradle plugin: OpenUI runtime and KSP processor setup, and the openuiExportSpec task."

java {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
}

dependencies {
    // Brings the KSP Gradle plugin, so an app needs no KSP plugin line of its own. A required version,
    // not a preferred one: AGP 9.5.3 publishes a constraint on KSP 2.2.10-2.0.2, which does not know
    // AGP's built-in Kotlin ("Using kotlin.sourceSets DSL ... is not allowed"), and a constraint beats
    // a preference. A newer KSP the app's build asks for still wins (Gradle takes the highest).
    implementation("com.google.devtools.ksp:symbol-processing-gradle-plugin") { version { require("2.3.14") } }
    // The Android variant API (provided by the app's AGP at runtime).
    compileOnly("com.android.tools.build:gradle-api:9.5.3")
    compileOnly("org.jetbrains.kotlin:kotlin-gradle-plugin-api:2.4.21")   // what gradle-api 9.5.3 needs, at this build's Kotlin
}

// The plugin adds <group>:openui and <group>:openui-ksp at its own version: both compiled in from
// the coordinates above (OpenUIBuildInfo), so a published plugin always matches its libraries.
val buildInfo = tasks.register("openuiBuildInfo") {
    val group = project.group.toString()
    val version = project.version.toString()
    val out = layout.buildDirectory.dir("generated/sources/openuiBuildInfo")
    inputs.property("group", group)
    inputs.property("version", version)
    outputs.dir(out)
    doLast {
        val file = out.get().file("dev/openui/gradle/OpenUIBuildInfo.java").asFile
        file.parentFile.mkdirs()
        file.writeText(
            """
            |package dev.openui.gradle;
            |
            |/** The Maven coordinates this plugin was built with (generated from openui-coordinates.gradle.kts). */
            |final class OpenUIBuildInfo {
            |    private OpenUIBuildInfo() {}
            |
            |    static final String GROUP = "$group";
            |    static final String VERSION = "$version";
            |}
            |""".trimMargin()
        )
    }
}
sourceSets.main { java.srcDir(buildInfo) }

gradlePlugin {
    website.set("https://github.com/thesysdev/openui")
    vcsUrl.set("https://github.com/thesysdev/openui")
    plugins {
        create("openui") {
            id = "dev.openui"
            implementationClass = "dev.openui.gradle.OpenUIPlugin"
            displayName = "OpenUI"
            description = "Adds the OpenUI runtime and processor to a Compose module and registers openuiExportSpec"
            tags.set(listOf("openui", "compose", "android", "ksp", "generative-ui"))
        }
    }
}

// The plugin's own publication (pluginMaven) and its marker (dev.openui:dev.openui.gradle.plugin) are
// created by java-gradle-plugin; the shared script adds the POM fields, sources, javadoc and signing.
apply(from = rootDir.resolve("../gradle/openui-publishing.gradle.kts"))

tasks.named<ValidatePlugins>("validatePlugins") {
    enableStricterValidation.set(true)
    failOnWarning.set(true)
}
