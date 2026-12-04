# Publishing to Maven Central (maintainers)

`com.vanniktech.maven.publish` uploads `com.openui:openui-lang`, `openui`, `openui-ksp`, `openui-gradle-plugin`
and the plugin marker `com.openui:com.openui.gradle.plugin` (what `plugins { id("com.openui") }` resolves) to
the Central Portal, signed, with sources and javadoc jars. The version is in `gradle/openui-coordinates.gradle.kts`.
Nothing is released automatically, and there is no CI workflow.

## One-time setup

1. A [Central Portal](https://central.sonatype.com) account with the namespace `com.openui`, verified with the
   DNS TXT record the Portal gives you on `openui.com`.
2. A GPG key with a passphrase and an expiry date, its public key published to `keys.openpgp.org`
   (`gpg --export <key id> | curl -T - https://keys.openpgp.org`, then confirm the email).
3. A Portal user token (Account, Generate User Token).

Secrets go in `~/.gradle/gradle.properties` (or `ORG_GRADLE_PROJECT_<name>` environment variables), never in
this repository:

```properties
mavenCentralUsername=<token username>
mavenCentralPassword=<token password>
signingInMemoryKey=<gpg --armor --export-secret-keys <key id>, newlines as \n>
signingInMemoryKeyId=<last 8 hex digits of the key id; optional>
signingInMemoryKeyPassword=<key passphrase>
```

Without them every other task still works; only the Central upload needs them.

## Release

From `packages/kotlin-lang`, on the commit to release:

```sh
./gradlew publishToMavenCentral
```

Then review the deployments in the Portal (Deployments: one for the libraries, one for the Gradle plugin,
an included build) and press Publish on each. Releases are permanent: a version can never be changed or
deleted, so a fix is a new patch version (1.3.1).
