package app.concertvault.tv.data.search

import java.io.File
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Test

/** The same vectors as the Mac's tests/unit/song-key.test.ts (spec 007 contracts/song-key.md). */
class SongKeyTest {
    @Serializable
    data class Vector(val `in`: String, val out: String?)

    @Test
    fun matchesSharedVectors() {
        // Unit tests run in tv/app; the fixture lives at the repository root.
        val file = File("../../tests/fixtures/song-keys.json")
        val vectors = Json.decodeFromString<List<Vector>>(file.readText())
        for (v in vectors) assertEquals(v.`in`, v.out, SongKey.of(v.`in`))
    }
}
