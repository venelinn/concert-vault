package app.concertvault.tv.data.search

import app.concertvault.tv.data.nas.NasCatalog
import app.concertvault.tv.data.nas.NasSource
import java.io.File
import kotlinx.serialization.json.Json
import org.junit.Assume.assumeTrue
import org.junit.Test

/** Manual probe: prints what search returns on the owner's real catalog (skipped when CV_CATALOG isn't set). */
class RealCatalogProbe {
    @Test
    fun probe() {
        val path = System.getenv("CV_CATALOG")
        assumeTrue(path != null)
        val catalog = Json { ignoreUnknownKeys = true }.decodeFromString<NasCatalog>(File(path!!).readText())
        val index = SearchIndex(catalog.concerts.map { it.toIndex() })
        val queries = (System.getenv("CV_QUERIES") ?: "pink|pnk floyd|floid|comfortably|wish you were|money|berlin|1994|gilmour|wembley|hotel california|u2|metalica|dark side|roling stones")
            .split('|')
        for (q in queries) {
            val byId = catalog.concerts.associateBy { it.id }
            val grid = index.searchConcerts(q).mapNotNull { byId[it] }
            println("=== '$q'  grid=${grid.size}: " + grid.take(5).joinToString(" | ") { "${it.artist} – ${it.title}" })
            for (s in index.suggest(q)) println("   ${s.kind}: ${s.label}  (${s.concertIds.size} concerts, ${s.hits.size} hits)")
        }
    }
}
