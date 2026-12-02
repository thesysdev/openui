import org.jetbrains.kotlin.gradle.dsl.JvmTarget

// OpenUI Lang for Kotlin (:openui-lang, package dev.openui.lang): the native parser and headless
// runtime, a file-for-file port of @openuidev/lang-core 1.2. Kotlin standard library only.
plugins {
    kotlin("jvm")
}

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_1_8)
    }
}
java {
    sourceCompatibility = JavaVersion.VERSION_1_8
    targetCompatibility = JavaVersion.VERSION_1_8
}

dependencies {
    testImplementation(kotlin("test"))
}

tasks.withType<Test>().configureEach { useJUnitPlatform() }
