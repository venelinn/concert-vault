package app.concertvault.tv.data.nas

import app.concertvault.tv.data.BrowseFilters
import app.concertvault.tv.data.DecadeCount
import app.concertvault.tv.data.Kind
import app.concertvault.tv.data.Picture
import app.concertvault.tv.data.QualityCount
import app.concertvault.tv.data.TypeCounts

/**
 * The Concerts tab's filters on the snapshot, as the Mac's catalog query applies them: within a field
 * any choice matches, across fields all must (genre case-insensitive, decade from `sortDate`).
 */
fun filterConcerts(concerts: List<ConcertNas>, f: BrowseFilters, inList: (ConcertNas) -> Boolean): List<ConcertNas> {
    val genres = f.genres.map { it.lowercase() }.toSet()
    val tags = f.sound.map { it.tag }.toSet()
    val tiers = f.picture.map { it.tier }.toSet()
    return concerts.filter { c ->
        (genres.isEmpty() || c.genres.any { it.lowercase() in genres }) &&
            (tags.isEmpty() || c.sound.any { it in tags }) &&
            (tiers.isEmpty() || c.resolution in tiers) &&
            (f.decades.isEmpty() || decadeOf(c) in f.decades) &&
            // Documentaries live in their own tab (spec 013): only the Type filter or My list shows them here.
            (if (f.kind == null) f.list || !c.film else c.film == (f.kind == Kind.Film)) &&
            // Home videos (spec 018) never show here; My list still does.
            (f.list || !c.home) &&
            (!f.list || inList(c))
    }
}

/** 1987-05-02 → 1980, as the Mac's `substr(sort_date, 1, 3) * 10`. */
fun decadeOf(c: ConcertNas): Int? = c.sortDate?.take(3)?.toIntOrNull()?.let { it * 10 }

/** The Filters panel's Picture, Decade and Type choices with how many concerts each has (whole catalog). */
data class NasFacets(val qualities: List<QualityCount>, val decades: List<DecadeCount>, val types: TypeCounts)

fun facetsOf(all: List<ConcertNas>): NasFacets {
    val concerts = all.filterNot { it.home }
    val byTier = concerts.groupingBy { it.resolution }.eachCount()
    val qualities = Picture.entries.mapNotNull { p -> byTier[p.tier]?.let { QualityCount(p.tier, it) } }
    val decades = concerts.mapNotNull(::decadeOf).groupingBy { it }.eachCount().entries
        .sortedByDescending { it.key }.map { DecadeCount(it.key, it.value) }
    val films = concerts.count { it.film }
    return NasFacets(qualities, decades, TypeCounts(concert = concerts.size - films, film = films))
}
