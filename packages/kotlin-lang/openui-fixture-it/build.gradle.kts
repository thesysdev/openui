import org.jetbrains.kotlin.gradle.dsl.JvmTarget

// The shared cross-platform fixture (:openui-fixture-it, test only, not published): the library of
// src/test/resources/shared-fixture/reference.mjs (react-lang's zod) written with the typed API. The
// test compares the exported spec with react-lang's (expected-spec.json) and the prompt lang-core
// builds from it with react-lang's (expected-prompt.txt). The Swift renderer has the same fixture.
// An Android library like :openui-compose; its tests run on the JVM with Robolectric. The nested-list test is
// the module :openui-fixture-it:nested-list (nested-list/).
plugins {
    id("com.android.library")
    id("org.jetbrains.kotlin.plugin.compose")
    id("com.google.devtools.ksp")
}

android {
    namespace = "com.openui.fixture"
    compileSdk = 37
    defaultConfig { minSdk = 26 }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    testOptions { unitTests { isIncludeAndroidResources = true } }
    sourceSets.getByName("test").kotlin.directories += rootDir.resolve("openui-compose/src/testScene/kotlin").path
}
androidComponents {
    beforeVariants(selector().withBuildType("release")) { it.hostTests[com.android.build.api.variant.HostTestBuilder.UNIT_TEST_TYPE]?.enable = false }
}

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
    }
}

dependencies {
    testImplementation(project(":openui-compose"))
    kspTest(project(":openui-ksp"))
    kspTest("org.jetbrains.kotlin:kotlin-compiler-embeddable:2.4.21")   // the processor's lexer, at this build's Kotlin version
    testImplementation(kotlin("test-junit"))   // JUnit 4, which Robolectric runs
    testImplementation("org.robolectric:robolectric:4.18.1")
    testImplementation("androidx.activity:activity-compose:1.13.0")
    testImplementation("androidx.compose.ui:ui-test-manifest:1.12.1")
}

tasks.withType<Test>().configureEach {
    // The prompt is built by lang-core's generateSystemPrompt in Node, through this repository's
    // packages/react-lang once installed and built (pnpm install, pnpm --filter @openuidev/react-lang build).
    // -Popenui.reactLang=<dir> or OPENUI_REACT_LANG=<dir> names another folder whose package.json resolves
    // @openuidev/react-lang. Without one the prompt tests are skipped; the spec tests always run.
    val reactLang = providers.gradleProperty("openui.reactLang").orElse(providers.environmentVariable("OPENUI_REACT_LANG"))
        .orElse(rootDir.resolve("../react-lang").canonicalPath)
    systemProperty("openui.reactLang", reactLang.get())
}

// What the io.github.thesysdev.openui plugin sets up (this is the test compilation).
ksp {
    arg("openui.moduleName", "Fixture")
    arg("openui.compilation", "test")
}
