import org.jetbrains.kotlin.gradle.dsl.JvmTarget

// The OpenUI Compose renderer (:openui): the runtime an app depends on (parsing, state, queries,
// actions, forms, what generated components draw with). It ships no components: those come from
// component libraries (yours, or a published one). Its only dependencies are the
// JetBrains Compose common artifacts and the OpenUI Lang parser (:openui-lang), exported with
// `api` because parser value types reach apps through typealiases in dev.openui.compose.
plugins {
    kotlin("jvm")
    id("org.jetbrains.kotlin.plugin.compose")
}
apply(from = rootDir.resolve("gradle/skiko.gradle.kts"))

kotlin {
    explicitApi()
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
        optIn.add("dev.openui.compose.OpenUIInternalApi")
    }
}
java {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
}

dependencies {
    api("org.jetbrains.compose.runtime:runtime:1.12.2")
    api("org.jetbrains.compose.ui:ui:1.12.2")
    api("org.jetbrains.compose.foundation:foundation:1.12.2")
    api(project(":openui-lang"))
    testImplementation(kotlin("test"))
    testImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.9.0")
    // Desktop rendering for the composition tests, for the OS the tests run on (tests never ship).
    testImplementation("org.jetbrains.skiko:skiko-awt-runtime-${project.extra["skikoTarget"]}:0.150.2")
}

tasks.withType<Test>().configureEach { useJUnitPlatform() }
