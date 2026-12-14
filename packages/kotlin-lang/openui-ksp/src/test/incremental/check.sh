#!/bin/sh
# Incremental KSP check for openui-ksp (run from anywhere; needs the Gradle cache or network):
#
#   packages/kotlin-lang/openui-ksp/src/test/incremental/check.sh
#
# Builds project/ (Box, Deck and Lead, and t2/Plain.kt without annotations) with kspDebugKotlin, edits
# Plain.kt (Deck.kt imports t2.*, so KSP processes Deck.kt again, but not Box.kt), runs kspDebugKotlin
# again and requires the same generated files, then compiles. Deck and Lead name BoxComponent, which
# the run that is incremental does not see (KSP does not analyse code an earlier run generated): before
# the fix their generated code (DeckOpenUIComponent.kt, LeadOpenUIModel.kt) was lost. Extra arguments
# go to Gradle (e.g. --offline).
set -eu
here=$(cd "$(dirname "$0")" && pwd)
lang=$(cd "$here/../../../.." && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cp -R "$here/project/." "$work/"
cp -R "$lang/gradle" "$work/gradle"
cp "$lang/gradlew" "$work/gradlew"
cat > "$work/settings.gradle.kts" <<SETTINGS
pluginManagement { repositories { google(); gradlePluginPortal(); mavenCentral() } }
dependencyResolutionManagement { repositories { mavenCentral(); google() } }
rootProject.name = "openui-ksp-incremental"
includeBuild("$lang")
SETTINGS
cd "$work"
gen=build/generated/ksp/debug/kotlin
./gradlew -q "$@" kspDebugKotlin
find "$gen" -name '*.kt' | sort > before.txt
cp -R "$gen" clean
printf '\n// an edit\n' >> src/main/kotlin/t2/Plain.kt
./gradlew -q "$@" kspDebugKotlin
find "$gen" -name '*.kt' | sort > after.txt
if ! diff before.txt after.txt || ! diff -r clean "$gen"; then
    echo "FAIL: the incremental kspDebugKotlin run changed or lost generated code" >&2
    exit 1
fi
./gradlew -q "$@" compileDebugKotlin
echo "OK: $(wc -l < after.txt | tr -d ' ') generated files kept by the incremental run, and the module compiles"
