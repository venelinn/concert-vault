package app.concertvault.tv.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Text
import app.concertvault.tv.R
import app.concertvault.tv.data.ConcertSummary
import app.concertvault.tv.data.Shelf
import app.concertvault.tv.ui.theme.Palette
import coil3.compose.AsyncImage

/** More than this many concerts over several decades: one rail per decade. */
private const val ONE_RAIL_MAX = 8

/** Normalised artist name, for matching the same artist across concerts. */
fun artistMatchKey(artist: String?): String? = artist?.trim()?.lowercase()?.takeIf { it.isNotEmpty() }

/**
 * "More from <artist>" (opened from a concert page): only that artist's concerts, newest first, as
 * rails under the band's logo. One rail, or one per decade when there are many. OK opens a concert,
 * the play key plays it, Back returns to the concert page.
 */
@Composable
fun ArtistScreen(
    artist: String,
    logo: String?,
    backdrop: String?,
    concerts: List<ConcertSummary>,
    state: RailsState,
    onOpen: (id: String) -> Unit,
    onPlayId: (id: String) -> Unit,
    onToggleList: suspend (id: String, inList: Boolean) -> Boolean,
) {
    val backend = LocalBackend.current
    val res = LocalContext.current.resources
    val focus = remember { FocusRequester() }
    val shelves = remember(concerts) {
        val sorted = concerts.sortedWith(compareBy<ConcertSummary> { it.date == null }.thenByDescending { it.date })
        val byDecade = sorted.groupBy { c -> c.date?.take(4)?.toIntOrNull()?.let { it / 10 * 10 } }
        if (sorted.size <= ONE_RAIL_MAX || byDecade.size < 2) {
            listOf(Shelf("artist", res.getString(R.string.artist_rail_all), sorted))
        } else {
            byDecade.map { (decade, items) ->
                val title = decade?.let { res.getString(R.string.artist_rail_decade, it, items.size) } ?: res.getString(R.string.artist_rail_undated, items.size)
                Shelf("decade-${decade ?: "none"}", title, items)
            }
        }
    }
    LaunchedEffect(Unit) { runCatching { focus.requestFocus() } }

    Box(Modifier.fillMaxSize().background(Palette.Background)) {
        backdrop?.let { url ->
            AsyncImage(
                model = backend.api.resolve(url),
                imageLoader = backend.images,
                contentDescription = null,
                contentScale = ContentScale.Crop,
                alpha = 0.35f,
                modifier = Modifier.fillMaxSize(),
            )
        }
        Box(Modifier.fillMaxSize().background(Brush.verticalGradient(0f to Color.Transparent, 0.55f to Palette.Background)))
        // The band's name stays above the rails; the rails slide under it.
        Column(Modifier.fillMaxSize()) {
            Column(
                Modifier.padding(start = 48.dp, top = 32.dp, bottom = 4.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(stringResource(R.string.more_from_label).uppercase(), style = MaterialTheme.typography.labelMedium, color = Palette.Accent)
                BandTitle(artist, logo, maxWidth = 280.dp, maxHeight = 72.dp)
                Text(
                    pluralStringResource(R.plurals.artist_concerts, concerts.size, concerts.size),
                    style = MaterialTheme.typography.bodyMedium,
                    color = Palette.TextMuted,
                )
            }
            RailStack(
                shelves = shelves,
                state = state,
                focus = focus,
                onOpen = onOpen,
                onPlayId = onPlayId,
                onToggleList = onToggleList,
                onExitTop = { false },
                modifier = Modifier.weight(1f).padding(top = 8.dp),
            )
        }
    }
}
