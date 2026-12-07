plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
    id("com.openui")   // adds openui-compose and openui-ksp, and registers openuiExportSpec
}

android {
    namespace = "com.openui.example.orders"
    compileSdk = 37
    defaultConfig {
        applicationId = "com.openui.example.orders"
        minSdk = 26   // openui-compose's minimum
        targetSdk = 37
        versionCode = 1
        versionName = "1.0"
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    // The chat screen's tests run on the JVM with Robolectric, no device.
    testOptions { unitTests { isIncludeAndroidResources = true } }
}

// `./gradlew :app:openuiExportSpec` writes the library's spec (AppLibrary.kt) for the backend's prompt.
openui {
    library = "AppLibrary"
    specFile = rootProject.layout.projectDirectory.file("../backend/openui-spec.json")
}

// SpecDriftTest compares a fresh export with the committed spec: rerun it when that file changes,
// and after openuiExportSpec when both run in one build.
tasks.withType<Test>().configureEach {
    inputs.file(rootProject.layout.projectDirectory.file("../backend/openui-spec.json"))
        .withPropertyName("committedSpec")
        .withPathSensitivity(PathSensitivity.NONE)
    mustRunAfter("openuiExportSpec")
}

dependencies {
    implementation("com.openui:openui-intelligent-ui:1.3.0")

    // Compose 1.12.1 and Material 3 1.4.0, the Compose version openui-compose 1.3.0 is built with.
    implementation(platform("androidx.compose:compose-bom:2026.09.00"))
    implementation("androidx.compose.material3:material3")
    implementation("androidx.activity:activity-compose:1.13.0")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.11.1")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.11.1")
    implementation("androidx.browser:browser:1.10.0")   // Custom Tabs for the links answers open

    testImplementation(platform("androidx.compose:compose-bom:2026.09.00"))
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.robolectric:robolectric:4.18.1")
    testImplementation("androidx.compose.ui:ui-test-junit4")
    testImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.10.2")
    debugImplementation("androidx.compose.ui:ui-test-manifest")   // the test rule's activity
}
