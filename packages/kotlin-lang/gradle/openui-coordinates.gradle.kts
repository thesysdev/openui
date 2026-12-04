// The Maven coordinates of every OpenUI for Kotlin artifact, in one place: group `com.openui`
// (another with -Popenui.group=..., e.g. a fork publishing under its own namespace) and the version.
// Applied by packages/kotlin-lang and its openui-gradle-plugin build (and by builds that publish component
// libraries at the same coordinates); the plugin
// compiles both values in, so it adds the runtime and the processor at its own coordinates.
group = providers.gradleProperty("openui.group").getOrElse("com.openui")
version = "1.3.0"   // follows the openui-lang spec version (1.3); fixes are 1.3.x patch releases
