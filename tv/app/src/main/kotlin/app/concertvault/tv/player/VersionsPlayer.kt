package app.concertvault.tv.player

import app.concertvault.tv.data.prettyDate
import android.os.SystemClock
import androidx.annotation.OptIn
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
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
import app.concertvault.tv.data.ConcertDetail
import app.concertvault.tv.data.Song
import app.concertvault.tv.data.history.Session
import app.concertvault.tv.data.history.SessionTracker
import app.concertvault.tv.data.search.IndexConcert
import app.concertvault.tv.data.search.SongHit
import app.concertvault.tv.data.smb.SmbShares
import app.concertvault.tv.ui.theme.Palette
import kotlinx.coroutines.delay

/** How long a version's name stays on screen after it starts. */
private const val CAPTION_MS = 6_000L

/**
 * Song versions back to back (spec 007 US8, research R9): one playlist of clipped items, each from the
 * song's start to its end in its own concert. Each version played 30 s or more is a viewing of its concert.
 */
@OptIn(UnstableApi::class)
@Composable
fun VersionsPlayer(
    api: CatalogSource,
    hits: List<SongHit>,
    title: String,
    concerts: Map<String, IndexConcert>,
    audioMode: AudioMode,
    audioTrack: AudioTrackPref = AudioTrackPref.Best,
    smb: SmbShares?,
    onSession: (Session) -> Unit,
    onBack: () -> Unit,
) {
    var versions by remember { mutableStateOf<List<Pair<SongHit, ConcertDetail>>?>(null) }
    LaunchedEffect(hits) {
        versions = hits.mapNotNull { hit ->
            val detail = (api.concert(hit.concertId) as? ApiResult.Ok)?.value ?: return@mapNotNull null
            val file = detail.playlist.getOrNull(hit.fileIndex) ?: return@mapNotNull null
            if (!detail.available || file.url.isEmpty()) null else hit to detail
        }
    }
    val root = remember { FocusRequester() }
    Box(
        Modifier
            .fillMaxSize()
            .background(Color.Black)
            .focusRequester(root)
            .focusable()
            .onPreviewKeyEvent { e ->
                if (e.key == Key.Back || e.key == Key.Escape) {
                    if (e.type == KeyEventType.KeyUp) onBack()
                    return@onPreviewKeyEvent true
                }
                false
            },
    ) {
        LaunchedEffect(Unit) { runCatching { root.requestFocus() } }
        val list = versions
        when {
            list == null -> Text(stringResource(R.string.loading), Modifier.align(Alignment.Center), color = Palette.TextMuted)
            list.isEmpty() -> Text(stringResource(R.string.player_nothing), Modifier.align(Alignment.Center), style = MaterialTheme.typography.headlineSmall)
            else -> VersionsPlayback(api, list, title, concerts, audioMode, audioTrack, smb, onSession, onBack)
        }
    }
}

@OptIn(UnstableApi::class)
@Composable
private fun VersionsPlayback(
    api: CatalogSource,
    versions: List<Pair<SongHit, ConcertDetail>>,
    title: String,
    concerts: Map<String, IndexConcert>,
    audioMode: AudioMode,
    audioTrack: AudioTrackPref,
    smb: SmbShares?,
    onSession: (Session) -> Unit,
    onBack: () -> Unit,
) {
    val context = LocalContext.current
    val player = remember(versions) {
        buildPlayer(context, api::authFor, audioMode, smb, PreferringTrackSelector(context, audioTrack, AudioOutput.info(context).surround)).apply {
            setMediaItems(versions.map { (hit, detail) ->
                val clip = MediaItem.ClippingConfiguration.Builder().setStartPositionMs((hit.start * 1000).toLong())
                hit.end?.let { clip.setEndPositionMs((it * 1000).toLong()) }
                MediaItem.Builder()
                    .setMediaId("${hit.concertId}-${hit.fileIndex}-${hit.start}")
                    .setUri(api.resolve(detail.playlist[hit.fileIndex].url))
                    .setClippingConfiguration(clip.build())
                    .build()
            })
            prepare()
            playWhenReady = true
        }
    }
    // One tracker per version, made when that version starts (its own start time).
    val trackers = remember(versions) { HashMap<Int, SessionTracker>() }
    fun trackerFor(i: Int): SessionTracker? {
        val (hit, detail) = versions.getOrNull(i) ?: return null
        return trackers.getOrPut(i) {
            val number = concerts[hit.concertId]?.songs?.indexOfFirst { it.f == hit.fileIndex && it.s == hit.start }?.takeIf { it >= 0 }?.plus(1) ?: 1
            SessionTracker(detail.id, listOf(Song(number, hit.title, 0, 0.0)), listOf(hit.end?.let { it - hit.start }), null)
        }
    }
    var index by remember { mutableIntStateOf(0) }
    var caption by remember { mutableStateOf(true) }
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
            trackerFor(player.currentMediaItemIndex)?.tick(0, player.currentPosition / 1000.0, player.isPlaying, SystemClock.elapsedRealtime())
            trackers.values.forEach { t -> t.finish()?.let(onSession) }
            player.removeListener(listener)
            player.release()
        }
    }
    LaunchedEffect(player) {
        while (true) {
            index = player.currentMediaItemIndex
            trackerFor(index)?.tick(0, player.currentPosition / 1000.0, player.isPlaying, SystemClock.elapsedRealtime())
            delay(250)
        }
    }
    LaunchedEffect(index) {
        caption = true
        delay(CAPTION_MS)
        caption = false
    }

    Box(
        Modifier.fillMaxSize().focusRequester(keys).focusable().onPreviewKeyEvent { e ->
            if (e.type != KeyEventType.KeyDown) return@onPreviewKeyEvent false
            when (e.key) {
                Key.DirectionRight, Key.MediaNext -> { if (player.hasNextMediaItem()) player.seekToNextMediaItem(); true }
                Key.DirectionLeft, Key.MediaPrevious -> { if (player.hasPreviousMediaItem()) player.seekToPreviousMediaItem() else player.seekTo(0); true }
                Key.DirectionCenter, Key.Enter, Key.MediaPlayPause -> { if (player.isPlaying) player.pause() else player.play(); caption = true; true }
                Key.DirectionUp, Key.DirectionDown -> { caption = true; true }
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
        val (hit, detail) = versions[index.coerceIn(0, versions.lastIndex)]
        AnimatedVisibility(caption, enter = fadeIn(), exit = fadeOut(), modifier = Modifier.align(Alignment.TopStart)) {
            Column(
                Modifier.padding(start = 40.dp, top = 28.dp).width(560.dp)
                    .background(Color.Black.copy(alpha = 0.6f), RoundedCornerShape(10.dp)).padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text(stringResource(R.string.versions_now, index + 1, versions.size), style = MaterialTheme.typography.labelMedium, color = Palette.TextMuted)
                Text(hit.title.ifBlank { title }, style = MaterialTheme.typography.titleLarge)
                Text(
                    listOfNotNull(detail.artist, detail.date.prettyDate(), detail.venue, detail.city).joinToString(" · "),
                    style = MaterialTheme.typography.bodyMedium,
                    color = Palette.TextMuted,
                )
            }
        }
    }
}
