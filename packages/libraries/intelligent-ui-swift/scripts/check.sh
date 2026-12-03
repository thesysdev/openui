#!/bin/sh
# The library's checks, as CI or a reviewer runs them: no compiler warnings, then every test
# (SourceRulesTests reads the source for the patterns the library keeps out).
# Usage: scripts/check.sh [extra `swift` arguments, e.g. --scratch-path <dir>]
set -eu
cd "$(dirname "$0")/.."
OIU_STRICT=1 swift build --build-tests "$@"
OIU_STRICT=1 swift test "$@"
