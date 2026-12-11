// The Orders chat app: OpenUI for Jetpack Compose with the Intelligent UI library, from Maven Central.
pluginManagement {
    repositories {
        google()
        gradlePluginPortal()
        mavenCentral()
    }
}
dependencyResolutionManagement {
    repositories {
        google()
        mavenCentral()
    }
}
rootProject.name = "orders-chat"
include(":app")
