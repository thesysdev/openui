plugins {
    id("com.android.library") version "9.5.3" apply false
    id("org.jetbrains.kotlin.plugin.compose") version "2.4.21" apply false
    id("com.google.devtools.ksp") version "2.3.14" apply false
    id("com.vanniktech.maven.publish") version "0.37.0" apply false
    // Its tasks keep the public API dump (openui-intelligent-ui/api); registered in the module itself.
    id("org.jetbrains.kotlinx.binary-compatibility-validator") version "0.18.1" apply false
}

// Packaged as kotlin-lang packages its own artifacts: the same coordinates script (kotlin-lang's group,
// the runtime's version), the same publishing plugin (sources and javadoc jars, signing) and the same
// POM script. A build that includes this one gets this project substituted for its coordinates.
val descriptions = mapOf(
    "openui-intelligent-ui" to "Intelligent UI for Jetpack Compose: the Intelligent UI component library for OpenUI.",
)
val kotlinLang = rootDir.resolve("../../kotlin-lang")

// Anything else in this build (a local demo) is not published.
val published = subprojects.filter { it.name in descriptions }
subprojects {
    apply(from = kotlinLang.resolve("gradle/openui-coordinates.gradle.kts"))
}
configure(published) {
    description = descriptions.getValue(project.name)
    // An Android library: its release variant, an AAR.
    plugins.withId("com.android.library") {
        apply(plugin = "com.vanniktech.maven.publish")
        extensions.configure<com.vanniktech.maven.publish.MavenPublishBaseExtension> {
            publishToMavenCentral(automaticRelease = false)
            signAllPublications()   // required only when publishing to Central
        }
        apply(from = kotlinLang.resolve("gradle/openui-publishing.gradle.kts"))
    }
}

// As in kotlin-lang (publish the runtime and its Gradle plugin from there first):
//   ./gradlew publishToMavenLocal
//   ./gradlew publishAllToLocalRepository -Popenui.localRepo=/path/to/repo   (a folder, not ~/.m2)
tasks.register("publishToMavenLocal") {
    group = "publishing"
    description = "Publishes Intelligent UI to the local Maven repository"
    dependsOn(published.map { "${it.path}:publishToMavenLocal" })
}
tasks.register("publishAllToLocalRepository") {
    group = "publishing"
    description = "Publishes Intelligent UI to the folder -Popenui.localRepo names"
    dependsOn(published.map { "${it.path}:publishAllPublicationsToLocalRepository" })
}
