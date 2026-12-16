import org.jetbrains.kotlin.gradle.dsl.JvmTarget

// OpenUI Lang for Kotlin (:openui-lang, package com.openui.lang): the native parser and headless
// runtime, a file-for-file port of @openuidev/lang-core 1.3. Kotlin standard library only.
plugins {
    kotlin("jvm")
}

kotlin {
    explicitApi()
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_1_8)
        optIn.add("com.openui.lang.OpenUIInternalApi")
    }
}
java {
    sourceCompatibility = JavaVersion.VERSION_1_8
    targetCompatibility = JavaVersion.VERSION_1_8
}

dependencies {
    testImplementation(kotlin("test"))
}

tasks.withType<Test>().configureEach {
    useJUnitPlatform()
    // StreamingParityTest computes lang-core's results in Node (lang-core/reference.mjs) from this
    // repository's packages/lang-core and packages/react-ui once installed and built (pnpm install,
    // pnpm --filter @openuidev/react-ui... build). -Popenui.langCore=<dir> / OPENUI_LANG_CORE and
    // -Popenui.reactUi=<dir> / OPENUI_REACT_UI name other folders. Without them that test is skipped.
    for ((name, env, dir) in listOf(
        Triple("openui.langCore", "OPENUI_LANG_CORE", "lang-core"),
        Triple("openui.reactUi", "OPENUI_REACT_UI", "react-ui"),
    )) {
        val path = providers.gradleProperty(name).orElse(providers.environmentVariable(env))
            .orElse(rootDir.resolve("../$dir").canonicalPath).get()
        systemProperty(name, path)
        inputs.files(fileTree("$path/dist")).withPropertyName("$name.dist").withPathSensitivity(PathSensitivity.RELATIVE)
    }
}
