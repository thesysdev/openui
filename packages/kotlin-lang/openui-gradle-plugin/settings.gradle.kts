// The OpenUI Gradle plugin `io.github.thesysdev.openui`, an included build of packages/kotlin-lang (pluginManagement { includeBuild }).
pluginManagement {
    repositories {
        gradlePluginPortal()
        mavenCentral()
    }
}
dependencyResolutionManagement {
    repositories {
        gradlePluginPortal()
        mavenCentral()
        google()
    }
}
rootProject.name = "openui-gradle-plugin"
