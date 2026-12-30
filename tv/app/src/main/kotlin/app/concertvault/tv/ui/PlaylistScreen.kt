package app.concertvault.tv.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.tv.material3.ClickableSurfaceDefaults
import androidx.tv.material3.Icon
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Surface
import androidx.tv.material3.Text
import app.concertvault.tv.R
import app.concertvault.tv.data.ConcertSummary
import app.concertvault.tv.data.Playlist
import app.concertvault.tv.data.PlaylistItem
import app.concertvault.tv.data.clock
import app.concertvault.tv.data.isSongList
import app.concertvault.tv.data.prettyDate
import app.concertvault.tv.ui.theme.Palette
import coil3.compose.AsyncImage
import kotlinx.coroutines.delay

/**
 * One playlist (spec 011 US3/US4): its cover, name, count and length, Play all and Shuffle, and its
 * entries. OK on an entry plays the playlist from there; holding OK opens Move up / Move down /
 * Remove. Delete asks for a second OK. A collection (spec 012) is read-only and has Surprise me.
 */
@Composable
fun PlaylistScreen(
    playlist: Playlist,
    concerts: Map<String, ConcertSummary>,
    onPlay: (from: Int, shuffle: Boolean) -> Unit,
    onMove: (from: Int, to: Int) -> Unit,
    onRemove: (PlaylistItem) -> Unit,
    onDelete: () -> Unit,
    /** Collections: plays one of its concerts at random. */
    onSurprise: (() -> Unit)? = null,
    /** Holding OK on a whole concert or an episode: mark it watched or unwatched. */
    onSetWatched: ((PlaylistItem, Boolean) -> Unit)? = null,
    /** Holding OK on a whole concert: play it from the beginning (its progress cleared). */
    onStartOver: ((Int) -> Unit)? = null,
    /** The entry that had focus when something was played from here (back from the player); null = the first. */
    focusIndex: Int? = null,
    /** Remembers the entry OK was pressed on, so Back from the player lands on it again. */
    onRemember: (Int) -> Unit = {},
) {
    val backend = LocalBackend.current
    val play = remember { FocusRequester() }
    var menuFor by remember { mutableStateOf<Int?>(null) }
    var episodeMenuFor by remember { mutableStateOf<Int?>(null) }
    var confirmDelete by remember { mutableStateOf(false) }
    LaunchedEffect(confirmDelete) {
        if (confirmDelete) {
            delay(3_000)
            confirmDelete = false
        }
    }
    val list = rememberLazyListState()
    val entryFocus = remember { FocusRequester() }
    // Focus starts on the list (the first entry, or the one played from last), not on Play all.
    val target = if (playlist.items.isEmpty()) null else (focusIndex ?: 0).coerceIn(0, playlist.items.lastIndex)
    LaunchedEffect(playlist.id) {
        if (target == null) {
            runCatching { play.requestFocus() }
            return@LaunchedEffect
        }
        if (list.layoutInfo.visibleItemsInfo.none { it.index == target }) runCatching { list.scrollToItem(target) }
        // The row is composed a frame after the scroll.
        repeat(5) {
            if (runCatching { entryFocus.requestFocus() }.isSuccess) return@LaunchedEffect
            delay(40)
        }
    }
    val backdrop = playlist.backdrop ?: playlist.items.firstNotNullOfOrNull { concerts[it.concertId]?.backdrop }

    Box(Modifier.fillMaxSize().background(Palette.Background)) {
        backdrop?.let {
            AsyncImage(model = backend.api.resolve(it), imageLoader = backend.images, contentDescription = null, contentScale = ContentScale.Crop, alpha = 0.18f, modifier = Modifier.fillMaxSize())
        }
        Row(Modifier.fillMaxSize().padding(start = 48.dp, end = 32.dp, top = 40.dp), horizontalArrangement = Arrangement.spacedBy(36.dp)) {
            Column(Modifier.width(300.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                PlaylistCover(playlist, concerts, 220.dp)
                Spacer(Modifier.height(4.dp))
                Text(stringResource(if (playlist.isShow) R.string.show_kind else if (playlist.isSongList) R.string.song_list_kind else if (playlist.auto) R.string.collection_kind else R.string.playlist_kind).uppercase(), style = MaterialTheme.typography.labelMedium, color = Palette.Accent)
                Text(playlistName(playlist), style = MaterialTheme.typography.headlineSmall, maxLines = 2, overflow = TextOverflow.Ellipsis)
                playlist.description?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = Palette.TextMuted, maxLines = if (playlist.isShow) 5 else 3, overflow = TextOverflow.Ellipsis) }
                Text(playlistMeta(playlist, concerts), style = MaterialTheme.typography.labelMedium, color = Palette.TextMuted)
                if (playlist.isShow) showProgress(playlist, concerts)?.let { sp ->
                    Text(showProgressLabel(sp), style = MaterialTheme.typography.labelMedium, color = Palette.Text)
                    ShowProgressBar(sp, Modifier.width(220.dp))
                }
                Spacer(Modifier.height(4.dp))
                val playable = playlist.items.isNotEmpty()
                if (playlist.isShow) {
                    // A TV show (spec 013): Play goes on from the episode in progress, else the first unwatched.
                    val next = nextEpisodeIndex(playlist.items.map { concerts[it.concertId]?.progress })
                    val item = playlist.items.getOrNull(next)
                    PillButton(
                        if (item?.season != null && item.episode != null) stringResource(R.string.show_play_episode, item.season, item.episode) else stringResource(R.string.playlist_play_all),
                        onClick = { onPlay(next, false) }, icon = Icons.Play, primary = true, enabled = playable, modifier = Modifier.focusRequester(play),
                    )
                } else {
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        PillButton(stringResource(R.string.playlist_play_all), onClick = { onPlay(0, false) }, icon = Icons.Play, primary = true, enabled = playable, modifier = Modifier.focusRequester(play))
                        PillButton(stringResource(R.string.playlist_shuffle), onClick = { onPlay(0, true) }, enabled = playable)
                    }
                }
                if (playlist.auto && !playlist.isSongList && !playlist.isShow && onSurprise != null) {
                    PillButton(stringResource(R.string.collection_surprise), onClick = onSurprise, icon = Icons.Shuffle, enabled = playable)
                }
                if (!playlist.auto || playlist.isSongList) {
                    PillButton(
                        stringResource(if (confirmDelete) R.string.playlist_delete_again else R.string.playlist_delete),
                        onClick = { if (confirmDelete) onDelete() else confirmDelete = true },
                    )
                }
            }
            if (playlist.items.isEmpty()) {
                Text(stringResource(R.string.playlist_empty), style = MaterialTheme.typography.bodyLarge, color = Palette.TextMuted, modifier = Modifier.padding(top = 8.dp))
            } else {
                LazyColumn(state = list, contentPadding = PaddingValues(top = 4.dp, bottom = 40.dp, end = 16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    itemsIndexed(playlist.items, key = { i, it -> "${it.key}-$i" }) { i, item ->
                        val focus = if (i == target) Modifier.focusRequester(entryFocus) else Modifier
                        val open = { onRemember(i); onPlay(i, false) }
                        if (playlist.isShow) EpisodeRow(item, concerts[item.concertId], onClick = open, onLongClick = if (onSetWatched == null) null else ({ episodeMenuFor = i }), modifier = focus)
                        // Hold OK: move and remove (own playlists), and for a whole concert Start over and watched.
                        else EntryRow(i, item, concerts[item.concertId], onClick = open, onLongClick = if (playlist.auto && item.isSong) null else ({ onRemember(i); menuFor = i }), modifier = focus)
                    }
                }
            }
        }
    }

    menuFor?.let { i ->
        val item = playlist.items.getOrNull(i)
        if (item == null) menuFor = null else {
            val progress = concerts[item.concertId]?.progress
            val concert = !item.isSong
            EntryMenu(
                canEdit = !playlist.auto,
                canUp = i > 0,
                canDown = i < playlist.items.lastIndex,
                onUp = { onMove(i, i - 1); menuFor = null },
                onDown = { onMove(i, i + 1); menuFor = null },
                onRemove = { onRemove(item); menuFor = null },
                // Start over only when there is somewhere to start over from.
                onStartOver = if (concert && onStartOver != null && progress != null && (progress.watched || progress.playedSeconds >= 30)) ({ onStartOver(i); menuFor = null }) else null,
                watched = progress?.watched == true,
                onToggleWatched = if (concert && onSetWatched != null) ({ onSetWatched(item, progress?.watched != true); menuFor = null }) else null,
                onDismiss = { menuFor = null },
            )
        }
    }
    episodeMenuFor?.let { i ->
        val item = playlist.items.getOrNull(i)
        if (item == null || onSetWatched == null) episodeMenuFor = null else {
            val watched = concerts[item.concertId]?.progress?.watched == true
            WatchedMenu(watched, onToggle = { onSetWatched(item, !watched); episodeMenuFor = null }, onDismiss = { episodeMenuFor = null })
        }
    }
}

/** Holding OK on an episode: mark it watched, or unwatched again. */
@Composable
fun WatchedMenu(watched: Boolean, onToggle: () -> Unit, onDismiss: () -> Unit) {
    val first = remember { FocusRequester() }
    Dialog(onDismissRequest = onDismiss) {
        Column(Modifier.background(Palette.SurfaceRaised, RoundedCornerShape(16.dp)).padding(24.dp)) {
            PillButton(
                stringResource(if (watched) R.string.show_mark_unwatched else R.string.show_mark_watched),
                onClick = onToggle,
                icon = if (watched) null else Icons.Check,
                modifier = Modifier.focusRequester(first),
            )
        }
    }
    LaunchedEffect(Unit) { runCatching { first.requestFocus() } }
}

@Composable
private fun EntryRow(index: Int, item: PlaylistItem, concert: ConcertSummary?, onClick: () -> Unit, onLongClick: (() -> Unit)?, modifier: Modifier = Modifier) {
    val backend = LocalBackend.current
    val missing = concert == null
    Surface(
        onClick = onClick,
        onLongClick = onLongClick,
        modifier = modifier.fillMaxWidth(),
        shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(10.dp)),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1.02f),
        colors = ClickableSurfaceDefaults.colors(
            containerColor = Palette.Surface.copy(alpha = 0.6f),
            contentColor = Palette.Text,
            focusedContainerColor = Palette.SurfaceRaised,
            focusedContentColor = Palette.Text,
        ),
    ) {
        Row(Modifier.padding(horizontal = 12.dp, vertical = 8.dp).alpha(if (missing) 0.5f else 1f), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            Text("${index + 1}", style = MaterialTheme.typography.labelLarge, color = Palette.TextMuted, modifier = Modifier.width(24.dp))
            val p = if (item.isSong) null else concert?.progress
            Box(Modifier.size(width = 36.dp, height = 54.dp).clip(RoundedCornerShape(4.dp)).background(Palette.SurfaceRaised)) {
                concert?.poster?.let { AsyncImage(model = backend.api.resolve(it), imageLoader = backend.images, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize()) }
                // How far the concert was watched, as on show episodes: a full bar when watched.
                if (p?.watched == true) {
                    Box(Modifier.align(Alignment.BottomStart).fillMaxWidth().height(3.dp).background(Palette.Accent))
                } else if (p != null && p.playedSeconds >= 30 && (p.durationSeconds ?: 0.0) > 0) {
                    val share = (p.playedSeconds / p.durationSeconds!!).toFloat().coerceIn(0f, 1f)
                    Box(Modifier.align(Alignment.BottomStart).fillMaxWidth().height(3.dp).background(Palette.Text.copy(alpha = 0.3f))) {
                        Box(Modifier.fillMaxWidth(share).height(3.dp).background(Palette.Accent))
                    }
                }
            }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                val name = if (item.isSong) item.title.orEmpty() else (if (isVarious(concert?.artist) && concert?.show != null) listOf(concert.show) else listOfNotNull(concert?.artist, concert?.show)).joinToString(" – ")
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(name, style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                    if (p?.watched == true) Icon(Icons.Check, contentDescription = stringResource(R.string.show_watched), modifier = Modifier.size(16.dp), tint = Palette.Accent)
                }
                val state = when {
                    p?.watched == true -> stringResource(R.string.show_watched)
                    p != null && p.playedSeconds >= 30 -> stringResource(R.string.playlist_resume_at, clock(p.playedSeconds))
                    else -> null
                }
                val from = if (item.isSong) listOfNotNull(concert?.artist, concert?.show, concert?.date.prettyDate()) else listOfNotNull(state ?: stringResource(R.string.playlist_whole_concert), concert?.date.prettyDate())
                Text(from.joinToString(" · "), style = MaterialTheme.typography.bodySmall, color = Palette.TextMuted, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            val seconds = if (item.isSong) item.seconds else concert?.durationSeconds
            seconds?.let { Text(clock(it), style = MaterialTheme.typography.labelMedium, color = Palette.TextMuted) }
        }
    }
}

/** The episode Play starts (spec 013): the one in progress, else the first unwatched, else the first. */
fun nextEpisodeIndex(progress: List<app.concertvault.tv.data.Progress?>): Int {
    val started = progress.indexOfFirst { it != null && !it.watched && it.playedSeconds >= 30 }
    if (started >= 0) return started
    val unwatched = progress.indexOfFirst { it?.watched != true }
    return if (unwatched >= 0) unwatched else 0
}

/** How far into a show (spec 013): episodes watched, and the share of it seen (started ones count in part). */
data class ShowProgress(val watched: Int, val total: Int, val share: Float)

/** Null until something of the show has been watched. */
fun showProgress(p: Playlist, concerts: Map<String, ConcertSummary>): ShowProgress? {
    if (!p.isShow || p.items.isEmpty()) return null
    val progress = p.items.map { concerts[it.concertId]?.progress }
    val parts = progress.map { pr ->
        when {
            pr == null -> 0f
            pr.watched -> 1f
            (pr.durationSeconds ?: 0.0) > 0 && pr.playedSeconds >= 30 -> (pr.playedSeconds / pr.durationSeconds!!).toFloat().coerceIn(0f, 1f)
            else -> 0f
        }
    }
    if (parts.all { it == 0f }) return null
    return ShowProgress(progress.count { it?.watched == true }, p.items.size, parts.sum() / p.items.size)
}

@Composable
fun showProgressLabel(sp: ShowProgress): String =
    if (sp.watched == sp.total) stringResource(R.string.show_all_watched) else stringResource(R.string.show_watched_count, sp.watched, sp.total)

/** A thin bar: how much of the show has been seen. */
@Composable
fun ShowProgressBar(sp: ShowProgress, modifier: Modifier = Modifier) {
    Box(modifier.height(4.dp).clip(RoundedCornerShape(2.dp)).background(Palette.Text.copy(alpha = 0.25f))) {
        Box(Modifier.fillMaxWidth(sp.share.coerceIn(0.02f, 1f)).height(4.dp).background(Palette.Accent))
    }
}

/** A TV show's episode (spec 013): a wide frame with how far it was watched, number, name, length and what it's about. */
@Composable
private fun EpisodeRow(item: PlaylistItem, concert: ConcertSummary?, onClick: () -> Unit, onLongClick: (() -> Unit)?, modifier: Modifier = Modifier) {
    val backend = LocalBackend.current
    Surface(
        onClick = onClick,
        onLongClick = onLongClick,
        modifier = modifier.fillMaxWidth(),
        shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(12.dp)),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1.02f),
        colors = ClickableSurfaceDefaults.colors(
            containerColor = Palette.Surface.copy(alpha = 0.6f),
            contentColor = Palette.Text,
            focusedContainerColor = Palette.SurfaceRaised,
            focusedContentColor = Palette.Text,
        ),
    ) {
        Row(Modifier.padding(10.dp).alpha(if (concert == null) 0.5f else 1f), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            Box(Modifier.size(width = 160.dp, height = 90.dp).clip(RoundedCornerShape(8.dp)).background(Palette.SurfaceRaised)) {
                (concert?.backdrop ?: concert?.poster)?.let { AsyncImage(model = backend.api.resolve(it), imageLoader = backend.images, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize()) }
                val p = concert?.progress
                if (p?.watched == true) {
                    // Watched: a full bar under the frame (and a check after the name).
                    Box(Modifier.align(Alignment.BottomStart).fillMaxWidth().height(4.dp).background(Palette.Accent))
                } else if (p != null && p.playedSeconds >= 30 && (p.durationSeconds ?: 0.0) > 0) {
                    val share = (p.playedSeconds / p.durationSeconds!!).toFloat().coerceIn(0f, 1f)
                    Box(Modifier.align(Alignment.BottomStart).fillMaxWidth().height(3.dp).background(Palette.Text.copy(alpha = 0.3f))) {
                        Box(Modifier.fillMaxWidth(share).height(3.dp).background(Palette.Accent))
                    }
                }
            }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                    item.episode?.let { Text("$it", style = MaterialTheme.typography.titleSmall, color = Palette.TextMuted) }
                    Row(Modifier.weight(1f), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text(item.episodeName ?: stringResource(R.string.show_episode_number, item.episode ?: 0), style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                        // Watched: a check right after the name.
                        if (concert?.progress?.watched == true) Icon(Icons.Check, contentDescription = stringResource(R.string.show_watched), modifier = Modifier.size(16.dp), tint = Palette.Accent)
                    }
                    concert?.durationSeconds?.let { Text(durationLabel(it).orEmpty(), style = MaterialTheme.typography.labelMedium, color = Palette.TextMuted) }
                }
                item.episodePlot?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = Palette.TextMuted, maxLines = 3, overflow = TextOverflow.Ellipsis) }
            }
        }
    }
}

@Composable
private fun EntryMenu(
    canEdit: Boolean,
    canUp: Boolean,
    canDown: Boolean,
    onUp: () -> Unit,
    onDown: () -> Unit,
    onRemove: () -> Unit,
    onStartOver: (() -> Unit)?,
    watched: Boolean,
    onToggleWatched: (() -> Unit)?,
    onDismiss: () -> Unit,
) {
    val first = remember { FocusRequester() }
    Dialog(onDismissRequest = onDismiss) {
        Column(
            Modifier.background(Palette.SurfaceRaised, RoundedCornerShape(16.dp)).padding(24.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            // The concert's own actions first (as on its page), then the list's.
            var focusTaken = false
            fun firstOnce(): Modifier = if (!focusTaken) { focusTaken = true; Modifier.focusRequester(first) } else Modifier
            onStartOver?.let { PillButton(stringResource(R.string.playlist_start_over), onClick = it, icon = Icons.Previous, modifier = firstOnce()) }
            onToggleWatched?.let {
                PillButton(stringResource(if (watched) R.string.show_mark_unwatched else R.string.show_mark_watched), onClick = it, icon = if (watched) null else Icons.Check, modifier = firstOnce())
            }
            if (canEdit) {
                PillButton(stringResource(R.string.playlist_move_up), onClick = onUp, enabled = canUp, modifier = if (canUp) firstOnce() else Modifier)
                PillButton(stringResource(R.string.playlist_move_down), onClick = onDown, enabled = canDown, modifier = if (canDown) firstOnce() else Modifier)
                PillButton(stringResource(R.string.playlist_remove), onClick = onRemove, modifier = firstOnce())
            }
        }
    }
    LaunchedEffect(Unit) { runCatching { first.requestFocus() } }
}
