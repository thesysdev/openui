import org.jetbrains.kotlin.gradle.dsl.JvmTarget

// Intelligent UI (:openui-intelligent-ui): upstream's Intelligent UI library as Compose views, written
// with the typed API of com.openui:openui-compose. An Android library, as the runtime is. It
// depends on the runtime and on Compose foundation only (the runtime's own Compose version): no
// Material, no web view. Its tests run on the JVM with Robolectric (RenderScene), with no device.
plugins {
    id("com.android.library")
    id("org.jetbrains.kotlin.plugin.compose")
    id("com.openui")
}

android {
    namespace = "com.openui.intelligentui"
    compileSdk = 37   // AndroidX Compose 1.12 needs 37 to compile against
    defaultConfig {
        minSdk = 26
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    testOptions { unitTests { isIncludeAndroidResources = true } }
}
androidComponents {
    // The unit tests run once, on the debug variant.
    beforeVariants(selector().withBuildType("release")) { it.hostTests[com.android.build.api.variant.HostTestBuilder.UNIT_TEST_TYPE]?.enable = false }
}

kotlin {
    explicitApi()
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
    }
}

openui {
    moduleName.set("IntelligentUI")
    // The library openuiExportSpec writes: OpenUILibrary.IntelligentUI (IntelligentUI.kt).
    library.set("IntelligentUI")
    // Its prompt options, written into the spec next to it: IntelligentUIPromptOptions (PromptOptions.kt).
    promptOptions.set("IntelligentUIPromptOptions")
}

dependencies {
    api("com.openui:openui-compose:${project.version}")
    testImplementation(kotlin("test-junit"))   // JUnit 4, which Robolectric runs
    testImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.9.0")
    testImplementation("org.robolectric:robolectric:4.18.1")
    testImplementation("androidx.activity:activity-compose:1.13.0")   // the test scene's ComponentActivity
    testImplementation("androidx.compose.ui:ui-test-manifest:1.12.1")   // declares that activity
}

// Two test helpers evaluate programs headlessly with the runtime's parser (Replay, TableLogicTest), which
// the runtime keeps for OpenUI's own modules. The library itself uses the public API only.
tasks.withType<org.jetbrains.kotlin.gradle.tasks.KotlinCompile>().matching { "UnitTest" in it.name }.configureEach {
    compilerOptions.optIn.add("com.openui.lang.OpenUIInternalApi")
}

// Lint reads the build folder while it analyses the test sources, and the processor's run on those
// sources moves files there: lint goes after it.
tasks.matching { it.name.startsWith("lintAnalyze") }.configureEach {
    mustRunAfter(tasks.matching { it.name.startsWith("ksp") })
}

// The public API dump (api/openui-intelligent-ui.api), kept as kotlin-lang keeps the runtime's: the
// validator does not detect an Android library built with AGP's built-in Kotlin, so its tasks are
// registered here on the release classes. `apiCheck` (part of `check`) fails on a change the dump does
// not show; `apiDump` records an intended one.
val apiBuild = tasks.register<kotlinx.validation.KotlinApiBuildTask>("apiBuild") {
    inputClassesDirs.from(tasks.named<org.jetbrains.kotlin.gradle.tasks.KotlinCompile>("compileReleaseKotlin").flatMap { it.destinationDirectory })
    outputApiFile.set(layout.buildDirectory.file("api/openui-intelligent-ui.api"))
}
val apiCheck = tasks.register<kotlinx.validation.KotlinApiCompareTask>("apiCheck") {
    group = "verification"
    description = "Checks the public API against api/openui-intelligent-ui.api"
    projectApiFile.set(layout.projectDirectory.file("api/openui-intelligent-ui.api"))
    generatedApiFile.set(apiBuild.flatMap { it.outputApiFile })
}
tasks.named("check") { dependsOn(apiCheck) }
tasks.register<Sync>("apiDump") {
    group = "other"
    description = "Writes the public API to api/openui-intelligent-ui.api"
    from(apiBuild.flatMap { it.outputApiFile })
    into(layout.projectDirectory.dir("api"))
}

tasks.withType<Test>().configureEach {
    // The screenshot tool (ScreenshotTool) runs only when given a folder: -Poiu.shots=<dir>.
    providers.gradleProperty("oiu.shots").orNull?.let { systemProperty("oiu.shots", it) }
}
