// The POM of every OpenUI for Kotlin publication, for Maven Central. Applied by the published modules
// and the openui-gradle-plugin build after com.vanniktech.maven.publish, which adds the sources and
// javadoc jars, signs, and uploads to the Central Portal (see PUBLISHING.md). The module's
// `description` is the POM's.
//   - on every Maven publication (the plugin's marker too): name, description, url, MIT license,
//     organization, developers, scm;
//   - a file repository named `local`, only when -Popenui.localRepo=<folder> is given:
//     `./gradlew publishAllPublicationsToLocalRepository -Popenui.localRepo=/path/to/repo`.
// Credentials and the signing key are never read from this repository: only from ~/.gradle/gradle.properties
// or ORG_GRADLE_PROJECT_* environment variables.

// Kotlin modules get an empty javadoc jar (Maven Central accepts it); the Java plugin's is real javadoc.
plugins.withId("java") {
    tasks.withType<Javadoc>().configureEach {
        (options as StandardJavadocDocletOptions).addBooleanOption("Xdoclint:none", true)
        (options as StandardJavadocDocletOptions).addStringOption("quiet")
    }
}

// Signing (signAllPublications) is required only for an upload to Maven Central: a build without a key
// still publishes to mavenLocal() or -Popenui.localRepo, unsigned. With a key it signs those too.
plugins.withId("signing") {
    extensions.configure<SigningExtension> {
        setRequired(java.util.concurrent.Callable { gradle.taskGraph.allTasks.any { "MavenCentral" in it.name } })
    }
}

extensions.configure<PublishingExtension> {
    publications.withType<MavenPublication>().configureEach {
        pom {
            name.convention(project.name)
            description.convention(provider { project.description })
            url.set("https://www.openui.com")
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
