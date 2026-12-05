// The Maven coordinates of every OpenUI for Kotlin artifact, in one place: the group (`io.github.thesysdev`;
// another with -Popenui.group=..., e.g. a fork publishing under its own namespace), the Gradle plugin id
// (`io.github.thesysdev.openui`; another with -Popenui.pluginId=...) and the version. The artifacts are
// <group>:openui-lang, <group>:openui-compose and <group>:openui-ksp, and the plugin's marker
// <pluginId>:<pluginId>.gradle.plugin.
// Applied by packages/kotlin-lang and its openui-gradle-plugin build (and by builds that publish component
// libraries at the same coordinates); the plugin compiles the group and version in, so it adds the
// runtime and the processor at its own coordinates.
group = providers.gradleProperty("openui.group").getOrElse("io.github.thesysdev")
version = "1.3.0"   // follows the openui-lang spec version (1.3); fixes are 1.3.x patch releases
extra["openui.pluginId"] = providers.gradleProperty("openui.pluginId").getOrElse("io.github.thesysdev.openui")
