package app.concertvault.tv.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyGridState
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Text
import app.concertvault.tv.R
import app.concertvault.tv.data.ConcertSummary
import app.concertvault.tv.data.Playlist
import app.concertvault.tv.ui.theme.Palette

/** Kept by the caller, so Back from a film or a show returns to the same place and card. */
class DocumentariesState {
    val grid = LazyGridState()
    /** The card opened last (a show's or a film's id). */
    var focusId by mutableStateOf<String?>(null)
}

/**
 * The Documentaries tab (spec 013): TV shows first, as cards that open the show's episodes (the play key
 * plays the next one), then the documentary films that aren't episodes of a show.
 */
@Composable
fun DocumentariesScreen(
    state: DocumentariesState,
    shows: List<Playlist>?,
    films: List<ConcertSummary>?,
    concerts: Map<String, ConcertSummary>,
    onOpenShow: (Playlist) -> Unit,
    onPlayShow: (Playlist) -> Unit,
    onOpenFilm: (ConcertSummary) -> Unit,
    onHome: () -> Unit,
    onConcerts: () -> Unit,
    onPlaylists: () -> Unit,
    onSearch: () -> Unit,
    onSettings: () -> Unit,
) {
    val first = remember { FocusRequester() }
    val ids = shows.orEmpty().map { it.id } + films.orEmpty().map { it.id }
    // Back from a film or show: the card opened last, else the first one.
    val firstId = state.focusId?.takeIf { it in ids } ?: ids.firstOrNull()
    LaunchedEffect(firstId) {
        if (firstId == null) return@LaunchedEffect
        // Its place in the grid (title, "Shows", the shows, "Films", the films), so it is laid out to take focus.
        val showCount = shows.orEmpty().size
        val index = shows.orEmpty().indexOfFirst { it.id == firstId }.takeIf { it >= 0 }?.let { 2 + it }
            ?: films.orEmpty().indexOfFirst { it.id == firstId }.let { 1 + (if (showCount > 0) 1 + showCount else 0) + 1 + it }
        val visible = state.grid.layoutInfo.visibleItemsInfo.any { it.index == index }
        if (!visible) runCatching { state.grid.scrollToItem(index) }
        runCatching { first.requestFocus() }
    }
    Column(Modifier.fillMaxSize().background(Palette.Background)) {
        TopNav(NavPage.Documentaries, onHome = onHome, onConcerts = onConcerts, onMyList = {}, onSettings = onSettings, onSearch = onSearch, onPlaylists = onPlaylists)
        LazyVerticalGrid(
            state = state.grid,
            columns = GridCells.Adaptive(160.dp),
            contentPadding = PaddingValues(start = 48.dp, end = 48.dp, top = 20.dp, bottom = 32.dp),
            horizontalArrangement = Arrangement.spacedBy(20.dp),
            verticalArrangement = Arrangement.spacedBy(24.dp),
        ) {
            item(span = { GridItemSpan(maxLineSpan) }, contentType = "title") {
                Text(stringResource(R.string.documentaries_title), style = MaterialTheme.typography.headlineMedium)
            }
            if (shows == null && films == null) {
                item(span = { GridItemSpan(maxLineSpan) }, contentType = "none") {
                    Text(stringResource(R.string.loading), color = Palette.TextMuted)
                }
            } else if (shows.isNullOrEmpty() && films.isNullOrEmpty()) {
                item(span = { GridItemSpan(maxLineSpan) }, contentType = "none") {
                    Text(stringResource(R.string.documentaries_none), style = MaterialTheme.typography.bodyLarge, color = Palette.TextMuted, modifier = Modifier.width(640.dp))
                }
            }
            if (!shows.isNullOrEmpty()) {
                item(span = { GridItemSpan(maxLineSpan) }, contentType = "title") {
                    Text(stringResource(R.string.documentaries_shows), style = MaterialTheme.typography.headlineSmall, modifier = Modifier.padding(top = 4.dp))
                }
                items(shows, key = { it.id }, contentType = { "show" }) { p ->
                    PlaylistCard(p, concerts, onClick = { state.focusId = p.id; onOpenShow(p) }, onPlay = { onPlayShow(p) }, modifier = if (p.id == firstId) Modifier.focusRequester(first) else Modifier)
                }
            }
            if (!films.isNullOrEmpty()) {
                item(span = { GridItemSpan(maxLineSpan) }, contentType = "title") {
                    Text(stringResource(R.string.documentaries_films), style = MaterialTheme.typography.headlineSmall, modifier = Modifier.padding(top = 12.dp))
                }
                items(films, key = { it.id }, contentType = { "film" }) { c ->
                    PosterCard(c, onClick = { state.focusId = c.id; onOpenFilm(c) }, width = 160.dp, modifier = if (c.id == firstId) Modifier.focusRequester(first) else Modifier)
                }
            }
        }
    }
}
