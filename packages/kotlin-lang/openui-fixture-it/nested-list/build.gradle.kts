import org.jetbrains.kotlin.gradle.dsl.JvmTarget

// The nested-list test (:openui-fixture-it:nested-list): declares OIU's any `Node` and a `Text`, names the
// named-types library of :openui-fixture-it already uses in its test compilation (names are unique per
// compilation), so it is a compilation, and a module, of its own. Test only, not published.
plugins {
    id("com.android.library")
    id("org.jetbrains.kotlin.plugin.compose")
    id("com.google.devtools.ksp")
}

android {
    namespace = "com.openui.fixture.nestedlist"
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
    kspTest("org.jetbrains.kotlin:kotlin-compiler-embeddable:2.4.21")
    testImplementation(kotlin("test-junit"))   // JUnit 4, which Robolectric runs
    testImplementation("org.robolectric:robolectric:4.18.1")
    testImplementation("androidx.activity:activity-compose:1.13.0")
    testImplementation("androidx.compose.ui:ui-test-manifest:1.12.1")
}

ksp {
    arg("openui.moduleName", "Fixture")
    arg("openui.compilation", "test")
}
