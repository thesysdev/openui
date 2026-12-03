plugins {
    kotlin("jvm") version "2.4.21" apply false
    id("org.jetbrains.kotlin.plugin.compose") version "2.4.21" apply false
    id("com.google.devtools.ksp") version "2.3.14" apply false   // :openui-fixture-it
}

// Maven coordinates <openui.group, default com.openui>:<module>:<version> (gradle/openui-coordinates.gradle.kts).
// A build that includes this one (includeBuild) gets these projects substituted for those coordinates.
// Publishing: gradle/openui-publishing.gradle.kts.
val descriptions = mapOf(
    "openui-lang" to "OpenUI Lang for Kotlin: the parser and headless runtime (Kotlin standard library only).",
    "openui" to "OpenUI for Jetpack Compose: renders OpenUI Lang with a component library.",
    "openui-ksp" to "The OpenUI KSP processor: OpenUI components, actions, functions and tools from annotated declarations.",
)

// :openui-fixture-it is a test-only module (the shared cross-platform fixture), not published.
val published = subprojects.filter { it.name in descriptions }
subprojects {
    apply(from = rootDir.resolve("gradle/openui-coordinates.gradle.kts"))
}
configure(published) {
    description = descriptions.getValue(project.name)
    plugins.withId("org.jetbrains.kotlin.jvm") {
        apply(plugin = "maven-publish")
        extensions.configure<PublishingExtension> {
            publications.create<MavenPublication>("maven") { from(components["java"]) }
        }
        apply(from = rootDir.resolve("gradle/openui-publishing.gradle.kts"))
    }
}

// Publishes the libraries and the com.openui Gradle plugin (an included build) together:
//   ./gradlew publishToMavenLocal
//   ./gradlew publishAllToLocalRepository -Popenui.localRepo=/path/to/repo   (a folder, not ~/.m2)
tasks.register("publishToMavenLocal") {
    group = "publishing"
    description = "Publishes the libraries and the com.openui Gradle plugin to the local Maven repository"
    dependsOn(published.map { "${it.path}:publishToMavenLocal" })
    dependsOn(gradle.includedBuild("openui-gradle-plugin").task(":publishToMavenLocal"))
}
tasks.register("publishAllToLocalRepository") {
    group = "publishing"
    description = "Publishes the libraries and the com.openui Gradle plugin to the folder -Popenui.localRepo names"
    dependsOn(published.map { "${it.path}:publishAllPublicationsToLocalRepository" })
    dependsOn(gradle.includedBuild("openui-gradle-plugin").task(":publishAllPublicationsToLocalRepository"))
}
