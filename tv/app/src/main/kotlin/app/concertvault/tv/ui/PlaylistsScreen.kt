package app.concertvault.tv.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.tv.material3.ClickableSurfaceDefaults
import androidx.tv.material3.Icon
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Surface
import androidx.tv.material3.Text
import app.concertvault.tv.R
import app.concertvault.tv.data.ConcertSummary
import app.concertvault.tv.data.Playlist
import app.concertvault.tv.ui.theme.Palette
import coil3.compose.AsyncImage

/** A playlist's name as shown. */
fun playlistName(p: Playlist): String = p.name

/** Total length: songs by their saved length, concerts by theirs. */
fun playlistSeconds(p: Playlist, concerts: Map<String, ConcertSummary>): Double =
    p.items.sumOf { if (it.isSong) it.seconds ?: 0.0 else concerts[it.concertId]?.durationSeconds ?: 0.0 }

/** "12 items · 2h 5min"; a TV show counts episodes (spec 013). */
@Composable
fun playlistMeta(p: Playlist, concerts: Map<String, ConcertSummary>): String =
    listOfNotNull(
        if (p.isShow) pluralStringResource(R.plurals.show_episodes, p.items.size, p.items.size) else pluralStringResource(R.plurals.playlist_items, p.items.size, p.items.size),
        durationLabel(playlistSeconds(p, concerts)),
    ).joinToString(" · ")

/** The cover (spec 011 FR-004): four posters in a 2×2 grid, one when there are fewer, or a plain tile. */
@Composable
fun PlaylistCover(p: Playlist, concerts: Map<String, ConcertSummary>, size: Dp, modifier: Modifier = Modifier) {
    val backend = LocalBackend.current
    val posters = p.cover?.let { listOf(it) } ?: p.items.map { it.concertId }.distinct().mapNotNull { concerts[it]?.poster }.let { if (it.size >= 4) it.take(4) else it.take(1) }
    Box(modifier.size(size).clip(RoundedCornerShape(12.dp)).background(Palette.SurfaceRaised), contentAlignment = Alignment.Center) {
        when (posters.size) {
            0 -> Icon(Icons.Setlist, contentDescription = null, modifier = Modifier.size(size * 0.35f), tint = Palette.TextMuted)
            1 -> AsyncImage(model = backend.api.resolve(posters[0]), imageLoader = backend.images, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
            else -> Column {
                posters.chunked(2).forEach { row ->
                    Row {
                        row.forEach { url ->
                            AsyncImage(model = backend.api.resolve(url), imageLoader = backend.images, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.size(size / 2))
                        }
                    }
                }
            }
        }
    }
}

/**
 * The Playlists tab (spec 011 US4): the owner's playlists, then the collections the Mac builds from
 * data (spec 012), as cards. OK opens one; the remote's play key plays it from the start.
 */
@Composable
fun PlaylistsScreen(
    playlists: List<Playlist>?,
    collections: List<Playlist>,
    concerts: Map<String, ConcertSummary>,
    /** My list as the first card (spec 013: it left the top tabs); its covers are the list's first concerts. */
    myList: Playlist?,
    onMyListOpen: () -> Unit,
    /** The home video playlists (spec 018), one per folder, right after My list. */
    homeVideos: List<Playlist> = emptyList(),
    onOpen: (Playlist) -> Unit,
    onPlay: (Playlist) -> Unit,
    onHome: () -> Unit,
    onConcerts: () -> Unit,
    onMyList: () -> Unit,
    onSearch: () -> Unit,
    onSettings: () -> Unit,
) {
    val first = remember { FocusRequester() }
    val firstId = myList?.id ?: playlists?.firstOrNull()?.id ?: collections.firstOrNull()?.id
    LaunchedEffect(firstId) { if (firstId != null) runCatching { first.requestFocus() } }
    Column(Modifier.fillMaxSize().background(Palette.Background)) {
        TopNav(NavPage.Playlists, onHome = onHome, onConcerts = onConcerts, onMyList = onMyList, onSettings = onSettings, onSearch = onSearch, onPlaylists = {})
        if (playlists == null) {
            Text(stringResource(R.string.playlists_title), style = MaterialTheme.typography.headlineMedium, modifier = Modifier.padding(start = 48.dp, top = 20.dp, bottom = 8.dp))
            Text(stringResource(R.string.loading), color = Palette.TextMuted, modifier = Modifier.padding(start = 48.dp))
            return@Column
        }
        LazyVerticalGrid(
            columns = GridCells.Adaptive(176.dp),
            contentPadding = PaddingValues(start = 48.dp, end = 48.dp, top = 20.dp, bottom = 32.dp),
            horizontalArrangement = Arrangement.spacedBy(20.dp),
            verticalArrangement = Arrangement.spacedBy(24.dp),
        ) {
            item(span = { GridItemSpan(maxLineSpan) }, contentType = "title") {
                Text(stringResource(R.string.playlists_title), style = MaterialTheme.typography.headlineMedium)
            }
            if (myList != null) {
                item(key = myList.id, contentType = "card") {
                    PlaylistCard(myList, concerts, onClick = onMyListOpen, onPlay = onMyListOpen, modifier = Modifier.focusRequester(first), meta = stringResource(R.string.my_list_card_meta))
                }
            }
            itemsIndexed(homeVideos, key = { _, p -> p.id }) { _, p ->
                PlaylistCard(p, concerts, onClick = { onOpen(p) }, onPlay = { onPlay(p) })
            }
            if (playlists.isEmpty()) {
                item(span = { GridItemSpan(maxLineSpan) }, contentType = "none") {
                    Text(stringResource(R.string.playlists_none), style = MaterialTheme.typography.bodyLarge, color = Palette.TextMuted, modifier = Modifier.width(640.dp))
                }
            }
            itemsIndexed(playlists, key = { _, p -> p.id }) { _, p ->
                PlaylistCard(p, concerts, onClick = { onOpen(p) }, onPlay = { onPlay(p) }, modifier = if (p.id == firstId) Modifier.focusRequester(first) else Modifier)
            }
            if (collections.isNotEmpty()) {
                item(span = { GridItemSpan(maxLineSpan) }, contentType = "title") {
                    Text(stringResource(R.string.collections_title), style = MaterialTheme.typography.headlineSmall, modifier = Modifier.padding(top = 12.dp))
                }
                itemsIndexed(collections, key = { _, p -> p.id }) { _, p ->
                    PlaylistCard(p, concerts, onClick = { onOpen(p) }, onPlay = { onPlay(p) }, modifier = if (p.id == firstId) Modifier.focusRequester(first) else Modifier)
                }
            }
        }
    }
}

@Composable
fun PlaylistCard(p: Playlist, concerts: Map<String, ConcertSummary>, onClick: () -> Unit, onPlay: () -> Unit, modifier: Modifier = Modifier, meta: String? = null) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Surface(
            onClick = onClick,
            modifier = modifier.fillMaxWidth().aspectRatio(1f).playKey(onPlay),
            shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(12.dp)),
            scale = ClickableSurfaceDefaults.scale(focusedScale = 1.06f),
            border = ClickableSurfaceDefaults.border(focusedBorder = androidx.tv.material3.Border(androidx.compose.foundation.BorderStroke(2.dp, Palette.Text), shape = RoundedCornerShape(12.dp))),
            colors = ClickableSurfaceDefaults.colors(containerColor = Palette.SurfaceRaised, focusedContainerColor = Palette.SurfaceRaised),
        ) {
            androidx.compose.foundation.layout.BoxWithConstraints(Modifier.fillMaxSize()) {
                PlaylistCover(p, concerts, maxWidth)
                // A show (spec 013): how far into it, on the cover; a check once every episode is watched.
                showProgress(p, concerts)?.let { sp ->
                    if (sp.watched == sp.total) {
                        Box(Modifier.align(Alignment.TopEnd).padding(8.dp).size(30.dp).clip(RoundedCornerShape(50)).background(Palette.Accent), contentAlignment = Alignment.Center) {
                            Icon(Icons.Check, contentDescription = stringResource(R.string.show_all_watched), modifier = Modifier.size(18.dp), tint = Palette.Text)
                        }
                    }
                    ShowProgressBar(sp, Modifier.align(Alignment.BottomStart).fillMaxWidth().padding(horizontal = 10.dp, vertical = 10.dp))
                }
            }
        }
        Text(playlistName(p), style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
        val sp = showProgress(p, concerts)
        if (sp != null) Text(showProgressLabel(sp), style = MaterialTheme.typography.labelMedium, color = Palette.Text, maxLines = 1)
        else Text(meta ?: playlistMeta(p, concerts), style = MaterialTheme.typography.labelMedium, color = Palette.TextMuted, maxLines = 1)
    }
}

/** The remote's play key on a focused control (acts on release). */
fun Modifier.playKey(onPlay: () -> Unit): Modifier = onPreviewKeyEvent { e ->
    if (e.key != Key.MediaPlay && e.key != Key.MediaPlayPause) return@onPreviewKeyEvent false
    if (e.type == KeyEventType.KeyUp) onPlay()
    true
}

/** Home's "Your playlists" row (spec 011); its cards open a playlist and have no card buttons. */
const val PLAYLISTS_SHELF = "playlists"
const val PLAYLIST_CARD = "playlist:"

/** A playlist as a Home card: its first concert's poster and backdrop, its name, count and length. */
fun playlistCard(p: Playlist, name: String, concerts: Map<String, ConcertSummary>): ConcertSummary {
    val first = p.items.firstNotNullOfOrNull { concerts[it.concertId] }
    return ConcertSummary(
        id = PLAYLIST_CARD + p.id,
        title = name,
        mediaType = "video",
        available = true,
        durationSeconds = playlistSeconds(p, concerts).takeIf { it > 0 },
        poster = first?.poster,
        backdrop = first?.backdrop,
        color = first?.color,
    )
}
