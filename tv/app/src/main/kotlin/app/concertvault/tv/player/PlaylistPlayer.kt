package app.concertvault.tv.player

import android.os.SystemClock
import androidx.annotation.OptIn
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.foundation.background
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Text
import app.concertvault.tv.R
import app.concertvault.tv.data.ApiResult
import app.concertvault.tv.data.AudioMode
import app.concertvault.tv.data.CatalogSource
import app.concertvault.tv.data.Clip
import app.concertvault.tv.data.ConcertDetail
import app.concertvault.tv.data.PlaylistItem
import app.concertvault.tv.data.Song
import app.concertvault.tv.data.clips
import app.concertvault.tv.data.history.Session
import app.concertvault.tv.data.history.SessionTracker
import app.concertvault.tv.data.prettyDate
import app.concertvault.tv.data.smb.SmbShares
import app.concertvault.tv.data.songsOf
import app.concertvault.tv.ui.theme.Palette
import kotlinx.coroutines.delay

private const val CAPTION_MS = 6_000L

/** One playable playlist entry: what it is, its concert, and the clips it plays (one per file for a concert). */
private data class Entry(val item: PlaylistItem, val detail: ConcertDetail, val clips: List<Clip>, val firstMedia: Int, val position: Int)

/**
 * A playlist played through (spec 011 US3): every entry in order (or shuffled), a whole concert as all
 * its files, a song from 1.5 s before its chapter to the next one. Entries that can't play (concert
 * unavailable, song gone) are skipped. ◀ ▶ previous/next entry, OK pause, ▼ Up next (OK there jumps).
 * Each entry played 30 s or more is a viewing of its concert, as for song versions.
 */
@OptIn(UnstableApi::class)
@Composable
fun PlaylistPlayer(
    api: CatalogSource,
    name: String,
    items: List<PlaylistItem>,
    startAt: Int,
    shuffle: Boolean,
    audioMode: AudioMode,
    audioTrack: AudioTrackPref = AudioTrackPref.Best,
    smb: SmbShares?,
    onSession: (Session) -> Unit,
    onBack: () -> Unit,
) {
    var entries by remember { mutableStateOf<List<Entry>?>(null) }
    LaunchedEffect(items) {
        val details = HashMap<String, ConcertDetail?>()
        // The playlist's own order (playback starts at the chosen entry), or shuffled.
        val order = items.withIndex().let { if (shuffle) it.shuffled() else it.toList() }
        var media = 0
        entries = order.mapNotNull { (position, item) ->
            val detail = details.getOrPut(item.concertId) { (api.concert(item.concertId) as? ApiResult.Ok)?.value } ?: return@mapNotNull null
            if (!detail.available) return@mapNotNull null
            val clips = item.clips(detail)?.filter { detail.playlist.getOrNull(it.fileIndex)?.url?.isNotEmpty() == true }
            if (clips.isNullOrEmpty()) return@mapNotNull null
            Entry(item, detail, clips, media, position).also { media += clips.size }
        }
    }
    val root = remember { FocusRequester() }
    Box(
        Modifier.fillMaxSize().background(Color.Black).focusRequester(root).focusable().onPreviewKeyEvent { e ->
            // While loading or with nothing to play, Back leaves; during playback the player handles keys.
            if (!entries.isNullOrEmpty() || (e.key != Key.Back && e.key != Key.Escape)) return@onPreviewKeyEvent false
            if (e.type == KeyEventType.KeyUp) onBack()
            true
        },
    ) {
        LaunchedEffect(Unit) { runCatching { root.requestFocus() } }
        val list = entries
        when {
            list == null -> Text(stringResource(R.string.loading), Modifier.align(Alignment.Center), color = Palette.TextMuted)
            list.isEmpty() -> Text(stringResource(R.string.playlist_nothing), Modifier.align(Alignment.Center), style = MaterialTheme.typography.headlineSmall)
            else -> Playback(api, name, list, if (shuffle) 0 else list.indexOfFirst { it.position >= startAt }.coerceAtLeast(0), audioMode, audioTrack, smb, onSession, onBack)
        }
    }
}

@OptIn(UnstableApi::class)
@Composable
private fun Playback(
    api: CatalogSource,
    name: String,
    entries: List<Entry>,
    first: Int,
    audioMode: AudioMode,
    audioTrack: AudioTrackPref,
    smb: SmbShares?,
    onSession: (Session) -> Unit,
    onBack: () -> Unit,
) {
    val context = LocalContext.current
    val player = remember(entries) {
        buildPlayer(context, api::authFor, audioMode, smb, PreferringTrackSelector(context, audioTrack, AudioOutput.info(context).surround)).apply {
            setMediaItems(entries.flatMap { e ->
                e.clips.map { c ->
                    val clip = MediaItem.ClippingConfiguration.Builder().setStartPositionMs((c.start * 1000).toLong())
                    c.end?.let { clip.setEndPositionMs((it * 1000).toLong()) }
                    MediaItem.Builder()
                        .setMediaId("${e.detail.id}-${c.fileIndex}-${c.start}")
                        .setUri(api.resolve(e.detail.playlist[c.fileIndex].url))
                        .setClippingConfiguration(clip.build())
                        .build()
                }
            }, entries[first].firstMedia, 0)
            prepare()
            playWhenReady = true
        }
    }
    fun entryAt(media: Int): Int = entries.indexOfLast { it.firstMedia <= media }.coerceAtLeast(0)
    // One tracker per entry, made when it starts.
    val trackers = remember(entries) { HashMap<Int, SessionTracker>() }
    fun trackerFor(i: Int): SessionTracker? {
        val e = entries.getOrNull(i) ?: return null
        return trackers.getOrPut(i) {
            if (e.item.isSong) {
                SessionTracker(e.detail.id, listOf(Song(1, e.item.title.orEmpty(), 0, 0.0)), listOf(e.clips.first().end?.let { it - e.clips.first().start }), null)
            } else {
                val lengths = e.detail.playlist.map { it.durationSeconds }
                SessionTracker(e.detail.id, songsOf(e.detail.playlist), lengths, lengths.takeIf { l -> l.all { it != null } }?.sumOf { it!! })
            }
        }
    }
    fun tick() {
        val media = player.currentMediaItemIndex
        val i = entryAt(media)
        val e = entries[i]
        val clip = e.clips.getOrNull(media - e.firstMedia) ?: return
        val file = if (e.item.isSong) 0 else clip.fileIndex
        trackerFor(i)?.tick(file, player.currentPosition / 1000.0 + if (e.item.isSong) 0.0 else clip.start, player.isPlaying, SystemClock.elapsedRealtime())
    }

    var current by remember { mutableIntStateOf(0) }
    var caption by remember { mutableStateOf(true) }
    var upNext by remember { mutableStateOf(false) }
    var picked by remember { mutableIntStateOf(0) }
    val keys = remember { FocusRequester() }
    LaunchedEffect(Unit) { runCatching { keys.requestFocus() } }

    DisposableEffect(player) {
        val listener = object : Player.Listener {
            override fun onPlaybackStateChanged(state: Int) {
                if (state == Player.STATE_ENDED) onBack()
            }
        }
        player.addListener(listener)
        onDispose {
            tick()
            trackers.values.forEach { t -> t.finish()?.let(onSession) }
            player.removeListener(listener)
            player.release()
        }
    }
    LaunchedEffect(player) {
        while (true) {
            current = entryAt(player.currentMediaItemIndex)
            tick()
            delay(250)
        }
    }
    LaunchedEffect(current) {
        caption = true
        delay(CAPTION_MS)
        caption = false
    }
    fun jump(to: Int) {
        val e = entries.getOrNull(to) ?: return
        player.seekTo(e.firstMedia, 0)
        player.play()
    }

    Box(
        Modifier.fillMaxSize().focusRequester(keys).focusable().onPreviewKeyEvent { e ->
            val back = e.key == Key.Back || e.key == Key.Escape
            if (back) {
                if (e.type == KeyEventType.KeyUp) { if (upNext) upNext = false else onBack() }
                return@onPreviewKeyEvent true
            }
            if (e.type != KeyEventType.KeyDown) return@onPreviewKeyEvent false
            if (upNext) {
                when (e.key) {
                    Key.DirectionUp -> picked = (picked - 1).coerceAtLeast(0)
                    Key.DirectionDown -> picked = (picked + 1).coerceAtMost(entries.lastIndex)
                    Key.DirectionCenter, Key.Enter -> { jump(picked); upNext = false }
                    Key.DirectionLeft -> upNext = false
                    Key.MediaPlayPause -> if (player.isPlaying) player.pause() else player.play()
                    else -> return@onPreviewKeyEvent false
                }
                return@onPreviewKeyEvent true
            }
            when (e.key) {
                Key.DirectionRight, Key.MediaNext -> { jump(current + 1); true }
                Key.DirectionLeft, Key.MediaPrevious -> { if (current > 0) jump(current - 1) else player.seekTo(entries[0].firstMedia, 0); true }
                Key.DirectionCenter, Key.Enter, Key.MediaPlayPause -> { if (player.isPlaying) player.pause() else player.play(); caption = true; true }
                Key.DirectionDown -> { picked = current; upNext = true; true }
                Key.DirectionUp -> { caption = true; true }
                else -> false
            }
        },
    ) {
        AndroidView(
            factory = { ctx ->
                PlayerView(ctx).apply {
                    this.player = player
                    useController = false
                    isFocusable = false
                    keepScreenOn = true
                    resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FIT
                }
            },
            modifier = Modifier.fillMaxSize(),
        )
        val now = entries[current.coerceIn(0, entries.lastIndex)]
        AnimatedVisibility(caption && !upNext, enter = fadeIn(), exit = fadeOut(), modifier = Modifier.align(Alignment.TopStart)) {
            Column(
                Modifier.padding(start = 40.dp, top = 28.dp).width(560.dp)
                    .background(Color.Black.copy(alpha = 0.6f), RoundedCornerShape(10.dp)).padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text(stringResource(R.string.playlist_now, name, current + 1, entries.size), style = MaterialTheme.typography.labelMedium, color = Palette.TextMuted)
                Text(entryTitle(now), style = MaterialTheme.typography.titleLarge)
                Text(
                    listOfNotNull(now.detail.artist, now.detail.date.prettyDate(), now.detail.venue, now.detail.city).joinToString(" · "),
                    style = MaterialTheme.typography.bodyMedium,
                    color = Palette.TextMuted,
                )
            }
        }
        AnimatedVisibility(
            upNext,
            enter = slideInHorizontally { it } + fadeIn(),
            exit = slideOutHorizontally { it } + fadeOut(),
            modifier = Modifier.align(Alignment.CenterEnd),
        ) {
            UpNext(name, entries, current, picked)
        }
    }
}

@Composable
private fun entryTitle(e: Entry): String =
    if (e.item.isSong) e.item.title.orEmpty() else listOfNotNull(e.detail.artist, e.detail.show).joinToString(" – ")

/** The playlist's entries beside the picture, the playing one marked, the picked one highlighted. */
@Composable
private fun UpNext(name: String, entries: List<Entry>, current: Int, picked: Int) {
    val state = rememberLazyListState()
    LaunchedEffect(picked) { state.animateScrollToItem((picked - 2).coerceAtLeast(0)) }
    Column(
        Modifier.fillMaxHeight().width(340.dp).padding(16.dp)
            .background(Palette.Background.copy(alpha = 0.92f), RoundedCornerShape(16.dp)).padding(vertical = 18.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(stringResource(R.string.playlist_up_next), style = MaterialTheme.typography.titleSmall, modifier = Modifier.padding(horizontal = 20.dp))
        Text(name, style = MaterialTheme.typography.labelMedium, color = Palette.TextMuted, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(horizontal = 20.dp))
        LazyColumn(state = state, verticalArrangement = Arrangement.spacedBy(2.dp)) {
            itemsIndexed(entries) { i, e ->
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = 8.dp)
                        .background(if (i == picked) Palette.Text.copy(alpha = 0.14f) else Color.Transparent, RoundedCornerShape(10.dp))
                        .padding(horizontal = 12.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Text("${i + 1}", style = MaterialTheme.typography.labelLarge, color = Palette.TextMuted, modifier = Modifier.width(22.dp))
                    Column(Modifier.weight(1f)) {
                        Text(entryTitle(e), style = MaterialTheme.typography.bodyMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(listOfNotNull(e.detail.artist, e.detail.date.prettyDate()).joinToString(" · "), style = MaterialTheme.typography.labelSmall, color = Palette.TextMuted, maxLines = 1)
                    }
                    if (i == current) {
                        Text(stringResource(R.string.player_current), style = MaterialTheme.typography.labelSmall, color = Palette.Text, modifier = Modifier.background(Palette.Accent, RoundedCornerShape(50)).padding(horizontal = 8.dp, vertical = 2.dp))
                    }
                }
            }
        }
    }
}
