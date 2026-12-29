package app.concertvault.tv.data.nas

import app.concertvault.tv.data.BrowseFilters
import app.concertvault.tv.data.DecadeCount
import app.concertvault.tv.data.Kind
import app.concertvault.tv.data.Picture
import app.concertvault.tv.data.QualityCount
import app.concertvault.tv.data.SoundTag
import app.concertvault.tv.data.TypeCounts
import org.junit.Assert.assertEquals
import org.junit.Test

class NasFiltersTest {
    private fun concert(
        id: String,
        genres: List<String> = emptyList(),
        sound: List<String> = emptyList(),
        resolution: String? = null,
        sortDate: String? = null,
        film: Boolean = false,
    ) = ConcertNas(id = id, mediaType = "video", available = true, genres = genres, sound = sound, resolution = resolution, sortDate = sortDate, film = film)

    private val all = listOf(
        concert("a", genres = listOf("Rock"), sound = listOf("5.1"), resolution = "Full HD", sortDate = "1987-05-02"),
        concert("b", genres = listOf("Metal"), sound = listOf("stereo"), resolution = "4K", sortDate = "2023-04-01"),
        concert("c", genres = listOf("Pop"), sound = listOf("immersive", "5.1"), resolution = "HD", sortDate = "1989-01-01", film = true),
        concert("d", genres = listOf("rock"), resolution = "SD"),
    )

    private fun ids(f: BrowseFilters, listed: Set<String> = emptySet()) = filterConcerts(all, f) { it.id in listed }.map { it.id }

    @Test
    // Documentaries live in their own tab (spec 013): without the Type filter the film "c" stays out.
    fun `no filters keeps every concert in order`() = assertEquals(listOf("a", "b", "d"), ids(BrowseFilters()))

    @Test
    fun `any choice within a field matches, genres case-insensitively`() {
        assertEquals(listOf("a", "b", "d"), ids(BrowseFilters(genres = setOf("ROCK", "Metal"))))
        assertEquals(listOf("a"), ids(BrowseFilters(sound = setOf(SoundTag.Ch51))))
        assertEquals(listOf("a", "b"), ids(BrowseFilters(picture = setOf(Picture.Uhd, Picture.FullHd))))
    }

    @Test
    fun `fields together must all match`() {
        assertEquals(listOf("a"), ids(BrowseFilters(genres = setOf("rock"), sound = setOf(SoundTag.Ch51))))
        assertEquals(listOf("a"), ids(BrowseFilters(decades = setOf(1980))))
        assertEquals(listOf("c"), ids(BrowseFilters(decades = setOf(1980), kind = Kind.Film)))
        assertEquals(listOf("a"), ids(BrowseFilters(decades = setOf(1980), kind = Kind.Concert)))
        assertEquals(listOf("b"), ids(BrowseFilters(list = true, picture = setOf(Picture.Uhd)), listed = setOf("a", "b")))
    }

    @Test
    fun `home videos stay out of Concerts and its counts, My list still shows them`() {
        val withHome = all + ConcertNas(id = "h", mediaType = "video", available = true, sortDate = "2020-03-10", home = true)
        assertEquals(listOf("a", "b", "d"), filterConcerts(withHome, BrowseFilters()) { false }.map { it.id })
        assertEquals(listOf("h"), filterConcerts(withHome, BrowseFilters(list = true)) { it.id == "h" }.map { it.id })
        assertEquals(TypeCounts(concert = 3, film = 1), facetsOf(withHome).types)
        assertEquals(listOf(DecadeCount(2020, 1), DecadeCount(1980, 2)), facetsOf(withHome).decades)
    }

    @Test
    fun `a concert without a date has no decade`() = assertEquals(emptyList<String>(), ids(BrowseFilters(decades = setOf(2020, 1980))).filter { it == "d" })

    @Test
    fun `facets count the whole catalog, best picture and newest decade first`() {
        val f = facetsOf(all)
        assertEquals(listOf(QualityCount("4K", 1), QualityCount("Full HD", 1), QualityCount("HD", 1), QualityCount("SD", 1)), f.qualities)
        assertEquals(listOf(DecadeCount(2020, 1), DecadeCount(1980, 2)), f.decades)
        assertEquals(TypeCounts(concert = 3, film = 1), f.types)
    }

    @Test
    fun `an older snapshot without picture or type shows neither`() {
        val f = facetsOf(listOf(concert("x", sortDate = "1999-01-01")))
        assertEquals(emptyList<QualityCount>(), f.qualities)
        assertEquals(TypeCounts(concert = 1, film = 0), f.types)
    }

    @Test
    fun `active counts every choice and My list, cleared keeps sort and grouping`() {
        val f = BrowseFilters(genres = setOf("Rock", "Pop"), list = true, kind = Kind.Film, group = false)
        assertEquals(4, f.active)
        assertEquals(BrowseFilters(group = false), f.cleared())
    }
}
