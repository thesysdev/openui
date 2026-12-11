// The versions kotlin-lang is built and tested with (packages/kotlin-lang/README.md).
plugins {
    id("com.android.application") version "9.5.3" apply false   // Kotlin built in
    id("org.jetbrains.kotlin.plugin.compose") version "2.4.21" apply false
    id("com.google.devtools.ksp") version "2.3.14" apply false
    id("com.openui") version "1.3.0" apply false   // adds openui-compose, openui-ksp and openuiExportSpec
}
