import org.jetbrains.kotlin.gradle.dsl.JvmTarget

// The OpenUI Compose renderer (:openui): the runtime an app depends on (parsing, state, queries,
// actions, forms, what generated components draw with). It ships no components: those come from
// component libraries (yours, or a published one). Its only dependencies are the
// JetBrains Compose common artifacts and the OpenUI Lang parser (:openui-lang), exported with
// `api` because parser value types reach apps through typealiases in com.openui.compose.
plugins {
    kotlin("jvm")
    id("org.jetbrains.kotlin.plugin.compose")
}
apply(from = rootDir.resolve("gradle/skiko.gradle.kts"))

kotlin {
    explicitApi()
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
        optIn.add("com.openui.compose.OpenUIInternalApi")
    }
}
java {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
}

// Compose Multiplatform 1.12.2 is AndroidX Compose 1.12.1 on Android.
val composeMultiplatform = "1.12.2"
val androidxCompose = "1.12.1"
val composeArtifacts = listOf("runtime", "ui", "foundation")

dependencies {
    for (name in composeArtifacts) api("org.jetbrains.compose.$name:$name:$composeMultiplatform")
    api(project(":openui-lang"))
    testImplementation(kotlin("test"))
    testImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.9.0")
    // Desktop rendering for the composition tests, for the OS the tests run on (tests never ship).
    testImplementation("org.jetbrains.skiko:skiko-awt-runtime-${project.extra["skikoTarget"]}:0.150.2")
}

tasks.withType<Test>().configureEach {
    useJUnitPlatform()
    // SpecSchemaTest and OnErrorParityTest compare with react-ui and react-lang, run in Node at test time
    // (react-ui/library.mjs, onerror-parity/reference.mjs) from this repository's packages once installed
    // and built (pnpm install, pnpm --filter @openuidev/react-ui... build). -Popenui.reactUi=<dir> /
    // OPENUI_REACT_UI and -Popenui.reactLang=<dir> / OPENUI_REACT_LANG name other folders. Without them
    // those comparisons are skipped.
    for ((name, env, dir) in listOf(
        Triple("openui.reactUi", "OPENUI_REACT_UI", "react-ui"),
        Triple("openui.reactLang", "OPENUI_REACT_LANG", "react-lang"),
    )) {
        val path = providers.gradleProperty(name).orElse(providers.environmentVariable(env))
            .orElse(rootDir.resolve("../$dir").canonicalPath).get()
        systemProperty(name, path)
        inputs.files(fileTree("$path/dist")).withPropertyName("$name.dist").withPathSensitivity(PathSensitivity.RELATIVE)
    }
}

// Gradle reads the .module file, where these stay the multiplatform artifacts (Android or desktop per consumer).
// The Kotlin plugin writes their desktop artifacts into the POM, which builds that read only the POM would take
// on Android too. The POM names the AndroidX Compose artifacts instead, as JetBrains' own runtime POM does.
plugins.withId("maven-publish") {
    extensions.configure<PublishingExtension> {
        publications.withType<MavenPublication>().configureEach {
            pom.withXml {
                val dependencies = asElement().getElementsByTagName("dependency")
                for (i in 0 until dependencies.length) {
                    val dependency = dependencies.item(i) as org.w3c.dom.Element
                    fun child(tag: String) = dependency.getElementsByTagName(tag).item(0)
                    val name = child("groupId").textContent.removePrefix("org.jetbrains.compose.")
                    if (name !in composeArtifacts || child("artifactId").textContent.removeSuffix("-desktop") != name) continue
                    child("groupId").textContent = "androidx.compose.$name"
                    child("artifactId").textContent = name
                    child("version").textContent = androidxCompose
                }
            }
        }
    }
}
