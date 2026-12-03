import org.jetbrains.kotlin.gradle.dsl.JvmTarget

// The incremental KSP check's project (check.sh): openui-ksp applied with KSP directly, as the component
// libraries do (no module object, whose aggregating output would make every run process every file).
plugins {
    kotlin("jvm") version "2.4.21"
    id("org.jetbrains.kotlin.plugin.compose") version "2.4.21"
    id("com.google.devtools.ksp") version "2.3.14"
}
kotlin { compilerOptions { jvmTarget.set(JvmTarget.JVM_17) } }
java {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
}
dependencies {
    implementation("com.openui:openui:0.1.0")
    ksp("com.openui:openui-ksp:0.1.0")
    ksp("org.jetbrains.kotlin:kotlin-compiler-embeddable:2.4.21")
}
