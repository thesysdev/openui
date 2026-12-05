// Intelligent UI for Jetpack Compose: upstream's @openuidev/intelligent-ui-library as Compose views,
// written with kotlin-lang's typed API (@OpenUIComponent, @OpenUIFunction).
//   :openui-intelligent-ui   openui-intelligent-ui/   the library (OpenUILibrary.IntelligentUI)
// The runtime, the processor and the io.github.thesysdev.openui Gradle plugin come from ../../kotlin-lang (included
// builds). Nothing in kotlin-lang depends on this build.
pluginManagement {
    includeBuild("../../kotlin-lang/openui-gradle-plugin")
    repositories {
        google()
        gradlePluginPortal()
        mavenCentral()
    }
}
dependencyResolutionManagement {
    repositories {
        mavenCentral()
        google()
    }
}
rootProject.name = "intelligent-ui-kotlin"

includeBuild("../../kotlin-lang")

include(":openui-intelligent-ui")
