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
}

// `./gradlew :app:openuiExportSpec` writes the library's spec (AppLibrary.kt) and the prompt options
// (PromptOptions.kt) for the backend's prompt.
openui {
    library = "AppLibrary"
    promptOptions = "AppPromptOptions"
    specFile = rootProject.layout.projectDirectory.file("../backend/openui-spec.json")
}

dependencies {
    implementation("com.openui:openui-intelligent-ui:1.3.1")

    // Compose 1.12.1 and Material 3 1.4.0, the Compose version openui-compose 1.3.1 is built with.
    implementation(platform("androidx.compose:compose-bom:2026.09.00"))
    implementation("androidx.compose.material3:material3")
    implementation("androidx.activity:activity-compose:1.13.0")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.11.1")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.11.1")
}
