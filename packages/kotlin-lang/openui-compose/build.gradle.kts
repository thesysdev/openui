import org.jetbrains.kotlin.gradle.dsl.JvmTarget

// The OpenUI Compose renderer (:openui-compose): the runtime an app depends on (parsing, state, queries,
// actions, forms, what generated components draw with). It ships no components: those come from
// component libraries (yours, or a published one). An Android library: its only dependencies are
// AndroidX Compose and the OpenUI Lang parser (:openui-lang), exported with `api` because the runtime's
// public API uses its value types (com.openui.lang: OpenUIValue, OpenUIObject, OpenUIError, ...).
plugins {
    id("com.android.library")
    id("org.jetbrains.kotlin.plugin.compose")
}

android {
    namespace = "com.openui.compose"
    compileSdk = 37   // AndroidX Compose 1.12 needs 37 to compile against
    defaultConfig {
        minSdk = 26
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    // The composition tests run on the JVM with Robolectric (no device or emulator), in a TestScene
    // (src/testScene, shared with the fixture modules' tests).
    testOptions { unitTests { isIncludeAndroidResources = true } }
    sourceSets.getByName("test").kotlin.directories += "src/testScene/kotlin"
}
androidComponents {
    // The unit tests run once, on the debug variant.
    beforeVariants(selector().withBuildType("release")) { it.hostTests[com.android.build.api.variant.HostTestBuilder.UNIT_TEST_TYPE]?.enable = false }
}

kotlin {
    explicitApi()
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
        optIn.add("com.openui.lang.OpenUIInternalApi")
    }
}

val androidxCompose = "1.12.1"

dependencies {
    api("androidx.compose.runtime:runtime:$androidxCompose")
    api("androidx.compose.ui:ui:$androidxCompose")
    api("androidx.compose.foundation:foundation:$androidxCompose")
    api(project(":openui-lang"))
    testImplementation(kotlin("test-junit"))   // JUnit 4, which Robolectric runs
    testImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.9.0")
    testImplementation("org.robolectric:robolectric:4.18.1")
    testImplementation("androidx.activity:activity-compose:1.13.0")   // the test scene's ComponentActivity
    testImplementation("androidx.compose.ui:ui-test-manifest:$androidxCompose")   // declares that activity
}

tasks.withType<Test>().configureEach {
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

// The public API dump (api/openui-compose.api, the root build's binary-compatibility-validator settings):
// the validator does not detect an Android library built with AGP's built-in Kotlin, so its tasks are
// registered here on the release classes.
val apiBuild = tasks.register<kotlinx.validation.KotlinApiBuildTask>("apiBuild") {
    inputClassesDirs.from(tasks.named<org.jetbrains.kotlin.gradle.tasks.KotlinCompile>("compileReleaseKotlin").flatMap { it.destinationDirectory })
    outputApiFile.set(layout.buildDirectory.file("api/openui-compose.api"))
    nonPublicMarkers.add("com.openui.lang.OpenUIInternalApi")
}
val apiCheck = tasks.register<kotlinx.validation.KotlinApiCompareTask>("apiCheck") {
    group = "verification"
    description = "Checks the public API against api/openui-compose.api"
    projectApiFile.set(layout.projectDirectory.file("api/openui-compose.api"))
    generatedApiFile.set(apiBuild.flatMap { it.outputApiFile })
}
tasks.named("check") { dependsOn(apiCheck) }
tasks.register<Sync>("apiDump") {
    group = "other"
    description = "Writes the public API to api/openui-compose.api"
    from(apiBuild.flatMap { it.outputApiFile })
    into(layout.projectDirectory.dir("api"))
}
