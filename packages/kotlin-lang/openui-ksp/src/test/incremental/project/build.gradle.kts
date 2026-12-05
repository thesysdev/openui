// The incremental KSP check's project (check.sh): openui-ksp applied with KSP directly, as the component
// libraries do (no module object, whose aggregating output would make every run process every file).
// An Android library, as an app's component module is.
plugins {
    id("com.android.library") version "9.5.3"
    id("org.jetbrains.kotlin.plugin.compose") version "2.4.21"
    id("com.google.devtools.ksp") version "2.3.14"
}
android {
    namespace = "t"
    compileSdk = 37
    defaultConfig { minSdk = 26 }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}
dependencies {
    implementation("com.openui:openui-compose:1.3.0")
    ksp("com.openui:openui-ksp:1.3.0")
    ksp("org.jetbrains.kotlin:kotlin-compiler-embeddable:2.4.21")
}
