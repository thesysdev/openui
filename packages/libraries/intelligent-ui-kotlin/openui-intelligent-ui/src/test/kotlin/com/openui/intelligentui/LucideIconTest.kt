package com.openui.intelligentui

import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PixelMap
import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import java.security.MessageDigest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** Draws [content] on white at density 1 and returns its pixels. */
internal fun pixels(width: Int, height: Int, content: @Composable () -> Unit): PixelMap {
    val scene = RenderScene(width, height, Density(1f)) {
        Box(Modifier.background(Color.White)) { content() }
    }
    try {
        return scene.frame().toPixelMap()
    } finally {
        scene.close()
    }
}

/** The bundled Lucide catalog, upstream's name matching, and the drawing. Ported from the Swift port's IconDrawingTests. */
@RunWith(RobolectricTestRunner::class)
class LucideIconTest {
    private fun sha256(bytes: ByteArray) = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

    @Test
    fun theCatalogLoadsEveryPinnedIconAndItsArtworkReads() {
        val catalog = assertNotNull(Lucide.catalog)
        val names = catalog.names.keys.sorted()
        // Digest of the sorted wire names in lucide-react 0.562.0's dynamicIconImports.
        assertEquals(1912, names.size)
        assertEquals("d89903f97f65a5b0c11177e462690ac5d6ab86dfd08db2d778ee35e8cfe6c535", sha256(names.joinToString("\n").toByteArray()))
        for (name in names) assertFalse(Lucide.artwork(name)?.shapes.isNullOrEmpty(), name)
        for ((key, markup) in catalog.artwork) assertNotNull(Lucide.readShapes(markup), key)
    }

    @Test
    fun theLucideLicenseShipsWithTheCatalog() {
        // The release notice: the ISC grant and the notice for Feather portions.
        val license = assertNotNull(Lucide.license())
        assertEquals("3c57143f22dac950efebf84002e360bba5458c7b90fe583b0667aaaef1a7256e", sha256(license.toByteArray()))
    }

    @Test
    fun namesMatchAsUpstreamMatchesThem() {
        val longSuffix = "A".repeat(32_768)
        val cases = listOf(
            "map-pin" to "map-pin", "MapPin" to "map-pin", "mapPin" to "map-pin",
            "  map_pin  " to "map-pin", "map pin" to "map-pin",
            "ArrowUp10" to "arrow-up-1-0", "Axis3d" to "axis-3d", "Grid2x2" to "grid-2x2",
            "home" to "house", "file-x-2" to "file-x-corner",
            "arrow-down-up" to "arrow-down-up", "ArrowUpDown" to "arrow-up-down",
            "move-right-up" to "move-up-right", "MoveRightUp" to "move-up-right",
            "MapPinDetailedMore" to "map-pin", "pin-map-extra" to "map-pin",
            "map-pin-́" to "map-pin",
            "map-pin-$longSuffix" to "map-pin",
            "unknown-glyph-name" to "circle-dot",
        )
        for ((input, key) in cases) {
            val expected = assertNotNull(Lucide.canonicalName(key), key)
            assertEquals(expected, Lucide.canonicalName(input), input.take(80))
        }
        assertNull(Lucide.canonicalName(""))
        assertNull(Lucide.canonicalName("   "))
        assertNotEquals(Lucide.canonicalName("arrow-up-down"), Lucide.canonicalName("arrow-down-up"))
        assertTrue(lucideHas("map-pin") && lucideHas("MapPin") && lucideHas("home"))
        assertFalse(lucideHas("unknown-glyph-name"))
        assertFalse(lucideHas(""))
    }

    private fun PixelMap.dark(x: Int, y: Int) = this[x, y].red < 0.5f
    private fun PixelMap.paintedIn(x0: Int, x1: Int, y0: Int, y1: Int) = (y0 until y1).any { y -> (x0 until x1).any { x -> this[x, y].red < 0.9f } }

    @Test
    fun aKnownIconDrawsInItsTint() {
        val px = pixels(32, 32) { LucideIcon("minus", 32.dp, Color.Black) }
        // The minus runs across the middle; a quarter down is clear.
        assertTrue(px.dark(16, 16), "${px[16, 16]}")
        assertEquals(Color.White, px[16, 8])
        val red = pixels(32, 32) { LucideIcon("minus", 32.dp, Color.Red) }
        assertTrue(red[16, 16].red > 0.9f && red[16, 16].green < 0.2f, "${red[16, 16]}")
    }

    @Test
    fun anUnknownNameDrawsTheFallbackAndABlankOneNothing() {
        val px = pixels(72, 24) {
            Row {
                LucideIcon("", 24.dp, Color.Black)
                LucideIcon("   ", 24.dp, Color.Black)
                LucideIcon("nonsense-glyph", 24.dp, Color.Black)
            }
        }
        assertFalse(px.paintedIn(0, 24, 0, 24), "a blank name draws nothing")
        assertFalse(px.paintedIn(24, 48, 0, 24), "a blank name draws nothing")
        assertTrue(px.paintedIn(48, 72, 0, 24), "an unknown name draws upstream's circle-dot fallback")
    }
}
