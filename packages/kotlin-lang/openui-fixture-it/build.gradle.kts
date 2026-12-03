import org.jetbrains.kotlin.gradle.dsl.JvmTarget

// The shared cross-platform fixture (:openui-fixture-it, test only, not published): the library of
// src/test/resources/shared-fixture/reference.mjs (react-lang's zod) written with the typed API. The
// test compares the exported spec with react-lang's (expected-spec.json) and the prompt lang-core
// builds from it with react-lang's (expected-prompt.txt). The Swift renderer has the same fixture.
plugins {
    kotlin("jvm")
    id("org.jetbrains.kotlin.plugin.compose")
    id("com.google.devtools.ksp")
}
apply(from = rootDir.resolve("gradle/skiko.gradle.kts"))

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
    }
}
java {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
}

dependencies {
    testImplementation(project(":openui"))
    kspTest(project(":openui-ksp"))
    kspTest("org.jetbrains.kotlin:kotlin-compiler-embeddable:2.4.21")   // the processor's lexer, at this build's Kotlin version
    testImplementation(kotlin("test"))
    testImplementation("org.jetbrains.skiko:skiko-awt-runtime-${project.extra["skikoTarget"]}:0.150.2")   // the named-types runtime test draws headless
}

tasks.withType<Test>().configureEach {
    useJUnitPlatform()
    // The prompt is built by lang-core's generateSystemPrompt in Node, through this repository's
    // packages/react-lang once installed and built (pnpm install, pnpm --filter @openuidev/react-lang build).
    // -Popenui.reactLang=<dir> or OPENUI_REACT_LANG=<dir> names another folder whose package.json resolves
    // @openuidev/react-lang. Without one the prompt tests are skipped; the spec tests always run.
    val reactLang = providers.gradleProperty("openui.reactLang").orElse(providers.environmentVariable("OPENUI_REACT_LANG"))
        .orElse(rootDir.resolve("../react-lang").canonicalPath)
    systemProperty("openui.reactLang", reactLang.get())
}

// What the com.openui plugin sets up (this is the test compilation).
ksp {
    arg("openui.moduleName", "Fixture")
    arg("openui.compilation", "test")
}

// The nested-list test (src/nestedList) declares OIU's any `Node` and a `Text`, names the named-types
// library already uses in the test compilation (names are unique per compilation): its own compilation.
val nestedList: SourceSet by sourceSets.creating
configurations[nestedList.implementationConfigurationName].extendsFrom(configurations.testImplementation.get())
configurations[nestedList.runtimeOnlyConfigurationName].extendsFrom(configurations.testRuntimeOnly.get())
dependencies {
    "ksp${nestedList.name.replaceFirstChar(Char::uppercase)}"(project(":openui-ksp"))
    "ksp${nestedList.name.replaceFirstChar(Char::uppercase)}"("org.jetbrains.kotlin:kotlin-compiler-embeddable:2.4.21")
}
val nestedListTest by tasks.registering(Test::class) {
    description = "Runs the nested-list test against react-lang's captured output."
    group = "verification"
    testClassesDirs = nestedList.output.classesDirs
    classpath = nestedList.runtimeClasspath
}
tasks.named("check") { dependsOn(nestedListTest) }
