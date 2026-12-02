// OpenUI for Kotlin: the OpenUI Lang parser, the Compose runtime, the KSP processor and the Gradle plugin.
//   :openui-lang          openui-lang/            the parser and headless runtime (Kotlin standard library only)
//   :openui               openui/                 the Compose runtime (no components)
//   :openui-ksp           openui-ksp/             the @OpenUIComponent processor (build time only)
//   :openui-fixture-it    openui-fixture-it/      the shared cross-platform fixture: react-lang spec and prompt parity (test only)
//   openui-gradle-plugin/ (included build)        the Gradle plugin `dev.openui`
// This build depends on nothing else in the repository (the shared fixture's prompt tests use packages/react-lang when built).
pluginManagement {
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
rootProject.name = "kotlin-lang"

includeBuild("openui-gradle-plugin")

include(":openui-lang", ":openui", ":openui-ksp", ":openui-fixture-it", ":openui-contract")
