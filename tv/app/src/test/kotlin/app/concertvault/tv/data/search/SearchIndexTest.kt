package app.concertvault.tv.data.search

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class SearchIndexTest {
    private val concerts = listOf(
        IndexConcert("a1", "Bryan Adams", null, "1985-07-13", "Wembley Stadium", "London", songs = listOf(
            IndexSong(0, 0.0, 240.0, "Summer of '69"), IndexSong(0, 240.0, 500.0, "Heaven"), IndexSong(0, 500.0, null, "Intro"),
        )),
        IndexConcert("a2", "Bryan Adams", null, "1997-09-26", "Slane Castle", "Slane", songs = listOf(IndexSong(1, 10.0, 300.0, "Summer Of 69 (Live)"))),
        IndexConcert("q1", "Queen", "Live Aid", "1985-07-13", "Wembley Stadium", "London", songs = listOf(IndexSong(0, 0.0, 120.0, "Radio Ga Ga"))),
        IndexConcert("m1", "Motörhead", null, "1981", "Hammersmith Odeon", "London"),
        IndexConcert("b1", "Б.Т.Р.", null, "2003-05-01", "НДК", "София", songs = listOf(IndexSong(0, 0.0, 200.0, "Спомен"))),
    )
    private val index = SearchIndex(concerts)

    private fun first(q: String) = index.suggest(q).firstOrNull()

    @Test
    fun songPrefixFindsTheSongAndEveryPerformance() {
        val s = index.suggest("summ").first { it.kind == SuggestionKind.Song }
        assertEquals("summer of 69", s.key)
        assertEquals(setOf("a1", "a2"), s.hits.map { it.concertId }.toSet())
        assertEquals(10.0, s.hits.first { it.concertId == "a2" }.start, 0.0)
    }

    @Test
    fun typosStillFindTheArtist() {
        val top3 = index.suggest("brain adams").take(3).map { it.label }
        assertTrue(top3.toString(), "Bryan Adams" in top3)
        assertEquals("Queen", index.suggest("qeen").first().label)
        assertEquals("Motörhead", first("motorhed")?.label)
    }

    @Test
    fun accentsCaseAndOtherAlphabets() {
        assertEquals("Motörhead", first("MOTOR")?.label)
        assertEquals("София", index.suggest("соф").first { it.kind == SuggestionKind.City }.label)
        assertEquals("Спомен", index.suggest("спом").first { it.kind == SuggestionKind.Song }.label)
    }

    @Test
    fun artistsRankAboveSongsAndPlacesAndAllWordsMustMatch() {
        val s = index.suggest("wembley")
        assertEquals(SuggestionKind.Venue, s.first().kind)
        assertEquals(listOf("a1", "q1"), s.first().concertIds)
        assertTrue(index.suggest("queen wembley").isEmpty() || index.suggest("queen wembley").all { it.label != "Bryan Adams" })
        assertEquals("1985", index.suggest("1985").first().label)
    }

    @Test
    fun nonSongsAndOneLetterGiveNothing() {
        assertTrue(index.suggest("intro").none { it.kind == SuggestionKind.Song })
        assertTrue(index.suggest("b").isEmpty())
    }

    @Test
    fun concertResultsUseSongsTyposAndSkipUnknownWords() {
        assertEquals(setOf("a1", "a2"), index.searchConcerts("summer of 69").toSet())
        assertEquals(listOf("q1"), index.searchConcerts("radio ga ga"))
        assertEquals(listOf("q1"), index.searchConcerts("qeen"))
        // "xq" matches nothing and is ignored; "adams" still finds both concerts.
        assertEquals(setOf("a1", "a2"), index.searchConcerts("xq adams").toSet())
        assertTrue(index.searchConcerts("zzzz").isEmpty())
    }

    @Test
    fun typosKeepTheFirstLetterAndNumbersMustMatch() {
        val idx = SearchIndex(listOf(
            IndexConcert("p", "Pink Floyd", null, "1994-10-20"), IndexConcert("l", "Linkin Park", null, "1992-01-01"),
        ))
        assertEquals(listOf("p"), idx.searchConcerts("pink"))
        assertEquals(listOf("p"), idx.searchConcerts("1994"))
        assertTrue(idx.suggest("1994").none { it.label == "1992" })
    }

    @Test
    fun songNamesLoseTrackNumbersArtistsAndFestivalTags() {
        val artists = setOf("metallica")
        assertEquals("Money", SearchIndex.songName("02. Money", artists))
        assertEquals("One", SearchIndex.songName("Metallica - One", artists))
        assertEquals("Battery", SearchIndex.songName("\"Battery\" [Metallica]", artists))
        assertEquals("Hole in the Sky (Black Sabbath cover)", SearchIndex.songName("\"Hole in the Sky\" (Black Sabbath cover) [Metallica]", artists))
        assertEquals("Eric Clapton - Layla", SearchIndex.songName("Eric Clapton - Layla", artists))
    }

    @Test
    fun concertsFoundBySongPlayFromIt() {
        assertEquals(240.0, index.songHits("heaven")["a1"]!!.start, 0.0)
        // The artist's name doesn't stop it, typos and a half-typed word don't either.
        assertEquals(setOf("a1", "a2"), index.songHits("bryan adams summer of 69").keys)
        assertEquals(setOf("a1", "a2"), index.songHits("sumer of 6").keys)
        assertEquals(1, index.songHits("summer")["a2"]!!.fileIndex)
        // Found by its own fields, not by a song: opens the concert.
        assertTrue(index.songHits("bryan adams").isEmpty())
        val clash = SearchIndex(listOf(IndexConcert("c", "The Clash", null, "1980-01-01", "Lyceum", "London", songs = listOf(IndexSong(0, 60.0, 200.0, "London Calling")))))
        assertTrue(clash.songHits("london").isEmpty())
        assertEquals(60.0, clash.songHits("london calling")["c"]!!.start, 0.0)
    }

    @Test
    fun fastEnoughFor3000Concerts() {
        val many = (0 until 3000).map { i ->
            IndexConcert("c$i", "Artist ${i % 900} ${listOf("Rock", "Blues", "Band", "Orchestra")[i % 4]}", null, "${1960 + i % 60}-01-01", "Venue $i Hall", "City ${i % 300}",
                songs = (0 until 15).map { j -> IndexSong(0, j * 240.0, null, "Song ${(i * 7 + j) % 5000} of the night") })
        }
        val big = SearchIndex(many)
        big.suggest("warmup")
        val started = System.nanoTime()
        for (q in listOf("artis", "orchestr", "song 42", "venu 12", "citty 3", "blues")) big.suggest(q)
        val perQueryMs = (System.nanoTime() - started) / 6 / 1_000_000.0
        assertTrue("per query: $perQueryMs ms", perQueryMs < 100)
    }
}
