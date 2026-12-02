// Publishing for every OpenUI for Kotlin artifact (Maven Central and Gradle Plugin Portal shape).
// Applied after the module's own plugins and openui-coordinates.gradle.kts; the module's
// `description` is the POM's.
//   - on every Maven publication: the POM (name, description, url, MIT license, scm, developers),
//     a sources jar and a javadoc jar (the Java modules' javadoc; empty for the Kotlin and Android
//     modules, which Maven Central accepts);
//   - signing, only when a key is given: -PsigningInMemoryKey=<ASCII-armored key> (or the environment
//     variable ORG_GRADLE_PROJECT_signingInMemoryKey), with signingInMemoryKeyId and
//     signingInMemoryKeyPassword when the key needs them. Off otherwise;
//   - a file repository named `local`, only when -Popenui.localRepo=<folder> is given:
//     `./gradlew publishAllPublicationsToLocalRepository -Popenui.localRepo=/path/to/repo`.
// No remote repository is configured here.
apply(plugin = "maven-publish")
apply(plugin = "signing")

val emptyJavadocJar = tasks.register<Jar>("openuiEmptyJavadocJar") {
    description = "An empty javadoc jar (Maven Central requires one per artifact)"
    archiveClassifier.set("javadoc")
}

// Kotlin/JVM and Java modules: sources and javadoc jars on the java component.
plugins.withId("java") {
    extensions.configure<JavaPluginExtension> {
        withSourcesJar()
        withJavadocJar()
    }
    tasks.withType<Javadoc>().configureEach {
        (options as StandardJavadocDocletOptions).addBooleanOption("Xdoclint:none", true)
        (options as StandardJavadocDocletOptions).addStringOption("quiet")
    }
}

extensions.configure<PublishingExtension> {
    publications.withType<MavenPublication>().configureEach {
        // Android libraries: AGP adds the sources jar (singleVariant { withSourcesJar() }); add the javadoc jar.
        if (plugins.hasPlugin("com.android.library")) artifact(emptyJavadocJar)
        pom {
            name.convention(project.name)
            description.convention(provider { project.description })
            url.set("https://github.com/thesysdev/openui")
            licenses {
                license {
                    name.set("MIT License")
                    url.set("https://opensource.org/licenses/MIT")
                    distribution.set("repo")
                }
            }
            organization {
                name.set("Thesys")
                url.set("https://www.thesys.dev")
            }
            developers {
                developer {
                    id.set("thesys")
                    name.set("Thesys")
                    organization.set("Thesys")
                    organizationUrl.set("https://www.thesys.dev")
                }
            }
            scm {
                url.set("https://github.com/thesysdev/openui")
                connection.set("scm:git:https://github.com/thesysdev/openui.git")
                developerConnection.set("scm:git:ssh://git@github.com/thesysdev/openui.git")
            }
        }
    }
    providers.gradleProperty("openui.localRepo").orNull?.let { folder ->
        repositories { maven { name = "local"; url = uri(file(folder)) } }
    }
}

val signingKey = providers.gradleProperty("signingInMemoryKey").orNull
if (signingKey != null) {
    extensions.configure<SigningExtension> {
        useInMemoryPgpKeys(
            providers.gradleProperty("signingInMemoryKeyId").orNull,
            signingKey,
            providers.gradleProperty("signingInMemoryKeyPassword").orNull,
        )
        sign(extensions.getByType<PublishingExtension>().publications)
    }
}
