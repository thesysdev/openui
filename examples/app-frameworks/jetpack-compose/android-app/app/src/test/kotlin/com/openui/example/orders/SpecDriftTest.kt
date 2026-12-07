package com.openui.example.orders

import com.openui.compose.OpenUISpecExport
import com.openui.lang.OpenUIInternalApi
import java.io.File
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

/**
 * The backend's committed spec is the library's: exports the spec to a temporary file, as
 * `./gradlew :app:openuiExportSpec` does, and fails if it differs from `backend/openui-spec.json`.
 * Runs with the unit tests, so `./gradlew check` fails on a stale spec.
 */
class SpecDriftTest {
    @get:Rule val temp = TemporaryFolder()

    @OptIn(OpenUIInternalApi::class)
    @Test
    fun theCommittedSpecMatchesTheLibrary() {
        val exported = temp.newFile("openui-spec.json")
        OpenUISpecExport.main(arrayOf("com.openui.example.orders.AppLibraryKt.AppLibrary", exported.path))

        val committed = File("../../backend/openui-spec.json")   // unit tests run in the app module's folder
        assertTrue(
            "backend/openui-spec.json is out of date: run ./gradlew :app:openuiExportSpec and commit it",
            exported.readText() == committed.readText(),
        )
    }
}
