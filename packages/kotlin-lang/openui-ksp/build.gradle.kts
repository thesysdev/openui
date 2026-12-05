import org.jetbrains.kotlin.gradle.dsl.JvmTarget

// The OpenUI KSP processor (:openui-ksp): turns `@OpenUIComponent @Composable fun X(...)`, `@OpenUIAction`
// data classes and `@OpenUIFunction` functions into `XComponent`, `XAction` and `XFunction` values built on :openui-compose's internal component representation
// (one generated file per declaration). The io.github.thesysdev.openui Gradle plugin adds it to `ksp`; it
// is never needed at runtime. KSP provides its own API to the processor, so the API is compile-only here.
plugins {
    kotlin("jvm")
}

kotlin {
    explicitApi()
    compilerOptions { jvmTarget.set(JvmTarget.JVM_17) }
}
java {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
}

// :openui-compose's compiled classes (its release variant), from the Android library's published API variant.
val openuiClasses = configurations.create("openuiClasses") {
    isCanBeConsumed = false
    isTransitive = false
    attributes {
        attribute(Usage.USAGE_ATTRIBUTE, objects.named(Usage.JAVA_API))
        attribute(Attribute.of("com.android.build.api.attributes.BuildTypeAttr", String::class.java), "release")
    }
}.let { configuration ->
    dependencies.add(configuration.name, project(":openui-compose"))
    configuration.incoming.artifactView { attributes { attribute(Attribute.of("artifactType", String::class.java), "android-classes-jar") } }.files
}

dependencies {
    compileOnly("com.google.devtools.ksp:symbol-processing-api:2.3.14")
    // Kotlin's own lexer, to read parameter defaults from source (SourceDefaults). Compile-only: the
    // app's build provides it at its own Kotlin version (the io.github.thesysdev.openui plugin adds
    // kotlin-compiler-embeddable:<the app's Kotlin version> to `ksp`), so the KSP classpath shared
    // with other processors never gets a second, pinned copy.
    compileOnly("org.jetbrains.kotlin:kotlin-compiler-embeddable:2.4.21")
    testImplementation("org.jetbrains.kotlin:kotlin-compiler-embeddable:2.4.21")
    testImplementation(kotlin("test"))
    testImplementation("com.google.devtools.ksp:symbol-processing-api:2.3.14")
    // ProcessorTest runs KSP2 in process on small sources (the same engine the Gradle plugin runs).
    testImplementation("com.google.devtools.ksp:symbol-processing-aa-embeddable:2.3.14")
    testImplementation("com.google.devtools.ksp:symbol-processing-common-deps:2.3.14")
    testImplementation("org.jetbrains.kotlinx:kotlinx-collections-immutable:0.4.0")   // ImmutableList / ImmutableMap props
    // The tests run KSP and kotlinc on sources that use :openui-compose. On this JVM module's test classpath:
    // :openui-compose's classes (the Android library's classes jar), :openui-lang, and Compose's JVM (desktop)
    // jars for the Compose symbols those sources name (Composable, Modifier). Test classpath only.
    testImplementation(files(openuiClasses))
    testImplementation(project(":openui-lang"))
    for (name in listOf("runtime", "ui", "foundation")) testImplementation("org.jetbrains.compose.$name:$name-desktop:1.12.2")
}

tasks.withType<Test>().configureEach { useJUnitPlatform() }
