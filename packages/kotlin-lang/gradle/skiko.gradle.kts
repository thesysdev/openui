// The skiko native runtime classifier of this machine (macos-arm64, linux-x64, windows-x64, ...), for the
// desktop render tests: `testImplementation("org.jetbrains.skiko:skiko-awt-runtime-${project.extra["skikoTarget"]}:<version>")`.
val os: String = System.getProperty("os.name")
val arch = if (System.getProperty("os.arch") in setOf("aarch64", "arm64")) "arm64" else "x64"
project.extensions.extraProperties["skikoTarget"] = when {
    os.startsWith("Mac") -> "macos-$arch"
    os.startsWith("Windows") -> "windows-$arch"
    else -> "linux-$arch"
}
