plugins {
    kotlin("jvm") version "2.4.21" apply false
    id("com.android.library") version "9.5.3" apply false   // :openui-compose, :openui-fixture-it (Kotlin built in)
    id("org.jetbrains.kotlin.plugin.compose") version "2.4.21" apply false
    id("com.google.devtools.ksp") version "2.3.14" apply false   // :openui-fixture-it
    id("com.vanniktech.maven.publish") version "0.37.0" apply false
    // The public API of :openui-lang and :openui-compose, dumped to <module>/api/<module>.api: `apiCheck`
    // (part of `check`) fails on a change the dump does not show; `apiDump` records an intended one.
    id("org.jetbrains.kotlinx.binary-compatibility-validator") version "0.18.1"
}

apiValidation {
    ignoredProjects += listOf("openui-ksp", "openui-fixture-it", "nested-list")
    // Declarations OpenUI's own modules share (@OpenUIInternalApi) are not public API.
    nonPublicMarkers += "com.openui.lang.OpenUIInternalApi"
}

// Maven coordinates <openui.group, default io.github.thesysdev>:<module>:<version> (gradle/openui-coordinates.gradle.kts).
// A build that includes this one (includeBuild) gets these projects substituted for those coordinates.
// Publishing: com.vanniktech.maven.publish (sources and javadoc jars, signing, the Central Portal upload)
// and gradle/openui-publishing.gradle.kts (the POM).
val descriptions = mapOf(
    "openui-lang" to "OpenUI Lang for Kotlin: the parser and headless runtime (Kotlin standard library only).",
    "openui-compose" to "OpenUI for Jetpack Compose: renders OpenUI Lang with a component library.",
    "openui-ksp" to "The OpenUI KSP processor: OpenUI components, actions, functions and tools from annotated declarations.",
)

// :openui-fixture-it is a test-only module (the shared cross-platform fixture), not published.
val published = subprojects.filter { it.name in descriptions }
subprojects {
    apply(from = rootDir.resolve("gradle/openui-coordinates.gradle.kts"))
}
configure(published) {
    description = descriptions.getValue(project.name)
    // :openui-lang and :openui-ksp are Kotlin/JVM jars; :openui-compose is an Android library (its release
    // variant, an AAR). The plugin picks the publication from the module's plugin.
    for (moduleType in listOf("org.jetbrains.kotlin.jvm", "com.android.library")) plugins.withId(moduleType) {
        apply(plugin = "com.vanniktech.maven.publish")
        extensions.configure<com.vanniktech.maven.publish.MavenPublishBaseExtension> {
            publishToMavenCentral(automaticRelease = false)   // the owner presses Publish in the Portal
            signAllPublications()                             // required only when publishing to Central
        }
        apply(from = rootDir.resolve("gradle/openui-publishing.gradle.kts"))
    }
}

// Publishes the libraries and the io.github.thesysdev.openui Gradle plugin (an included build) together:
//   ./gradlew publishToMavenLocal
//   ./gradlew publishAllToLocalRepository -Popenui.localRepo=/path/to/repo   (a folder, not ~/.m2)
//   ./gradlew publishToMavenCentral
tasks.register("publishToMavenLocal") {
    group = "publishing"
    description = "Publishes the libraries and the io.github.thesysdev.openui Gradle plugin to the local Maven repository"
    dependsOn(published.map { "${it.path}:publishToMavenLocal" })
    dependsOn(gradle.includedBuild("openui-gradle-plugin").task(":publishToMavenLocal"))
}
tasks.register("publishAllToLocalRepository") {
    group = "publishing"
    description = "Publishes the libraries and the io.github.thesysdev.openui Gradle plugin to the folder -Popenui.localRepo names"
    dependsOn(published.map { "${it.path}:publishAllPublicationsToLocalRepository" })
    dependsOn(gradle.includedBuild("openui-gradle-plugin").task(":publishAllPublicationsToLocalRepository"))
}
tasks.register("publishToMavenCentral") {
    group = "publishing"
    description = "Uploads the libraries and the io.github.thesysdev.openui Gradle plugin to the Maven Central Portal (released by hand there)"
    dependsOn(published.map { "${it.path}:publishToMavenCentral" })
    dependsOn(gradle.includedBuild("openui-gradle-plugin").task(":publishToMavenCentral"))
}
