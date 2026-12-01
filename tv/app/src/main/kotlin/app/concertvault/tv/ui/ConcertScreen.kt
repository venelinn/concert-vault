package app.concertvault.tv.ui

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.tv.material3.Border
import androidx.tv.material3.Button
import androidx.tv.material3.ButtonDefaults
import androidx.tv.material3.ClickableSurfaceDefaults
import androidx.tv.material3.Icon
import androidx.tv.material3.LocalContentColor
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.OutlinedButton
import androidx.tv.material3.Surface
import androidx.tv.material3.Text
import app.concertvault.tv.R
import app.concertvault.tv.data.ConcertDetail
import app.concertvault.tv.data.Song
import app.concertvault.tv.data.clock
import app.concertvault.tv.data.StartAt
import app.concertvault.tv.data.resumeAt
import app.concertvault.tv.data.songsOf
import app.concertvault.tv.data.startAt
import app.concertvault.tv.data.totalSeconds
import app.concertvault.tv.ui.theme.Palette
import coil3.compose.AsyncImage
import kotlinx.coroutines.launch

/**
 * A concert's page: a slowly drifting backdrop, the band's logo, details, Play and My list, and the
 * setlist as a row of songs (OK plays from that song). [onToggleList] saves on the Mac and returns
 * false if that failed (the toggle then flips back).
 */
@Composable
fun ConcertScreen(
    concert: ConcertDetail,
    onPlay: (StartAt?) -> Unit,
    onStartOver: () -> Unit,
    /** Clears the watched mark (and progress) without playing. */
    onMarkUnwatched: () -> Unit,
    onToggleList: suspend (inList: Boolean) -> Boolean,
) {
    val backend = LocalBackend.current
    val scope = rememberCoroutineScope()
    var inList by remember(concert.id) { mutableStateOf(concert.inMyList) }
    var listError by remember { mutableStateOf(false) }
    val first = remember { FocusRequester() }
    val songs = remember(concert.id) { songsOf(concert.playlist) }
    val offsets = remember(concert.id) { concert.playlist.runningFold(0.0) { acc, f -> acc + (f.durationSeconds ?: 0.0) } }
    // Refocus the main button whenever the page is (re)loaded, e.g. Play becoming Resume after watching.
    LaunchedEffect(concert) { runCatching { first.requestFocus() } }

    // A slow push-in on the backdrop, the "cinematic" touch.
    val drift = rememberInfiniteTransition(label = "drift")
    val zoom by drift.animateFloat(1f, 1.08f, infiniteRepeatable(tween(40_000, easing = LinearEasing), RepeatMode.Reverse), label = "zoom")

    Box(Modifier.fillMaxSize().background(parseColor(concert.color)?.copy(alpha = 0.35f) ?: Palette.Background)) {
        concert.backdrop?.let { url ->
            AsyncImage(
                model = backend.api.resolve(url),
                imageLoader = backend.images,
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize().graphicsLayer { scaleX = zoom; scaleY = zoom },
            )
        }
        Box(Modifier.fillMaxSize().background(Brush.horizontalGradient(0f to Palette.Background, 0.45f to Palette.Background.copy(alpha = 0.8f), 1f to Palette.Background.copy(alpha = 0.15f))))
        Box(Modifier.fillMaxSize().background(Brush.verticalGradient(0.5f to Color.Transparent, 1f to Palette.Background)))

        Column(Modifier.fillMaxSize().padding(top = 40.dp, bottom = 24.dp)) {
            Column(Modifier.padding(start = 48.dp).width(560.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                BandTitle(concert.artist, concert.logo, maxWidth = 280.dp, maxHeight = 84.dp)
                concert.show?.let { Text(it, style = MaterialTheme.typography.headlineMedium, maxLines = 2, overflow = TextOverflow.Ellipsis) }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    if (concert.metaLine.isNotBlank()) Text(concert.metaLine, style = MaterialTheme.typography.bodyMedium, color = Palette.TextMuted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    durationLabel(concert.durationSeconds)?.let { Chip(it) }
                    concert.quality?.let { Chip(it, strong = true) }
                    if (concert.progress?.watched == true) Chip(stringResource(R.string.watched))
                }
                // Left part-way: how far, and how much is left.
                val resume = concert.resumeAt()
                val total = concert.totalSeconds()
                val played = concert.progress?.playedSeconds
                if (resume != null && total != null && played != null && total > 0) {
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.width(160.dp).height(4.dp).clip(RoundedCornerShape(2.dp)).background(Palette.Text.copy(alpha = 0.25f))) {
                            Box(Modifier.fillMaxHeight().fillMaxWidth((played / total).toFloat().coerceIn(0f, 1f)).background(Palette.Progress))
                        }
                        durationLabel(total - played)?.let { Text(stringResource(R.string.time_left, it), style = MaterialTheme.typography.labelMedium, color = Palette.TextMuted) }
                    }
                }
                if (concert.formatLabel.isNotBlank()) Text(concert.formatLabel, style = MaterialTheme.typography.labelMedium, color = Palette.TextMuted)
                concert.plot?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = Palette.Text.copy(alpha = 0.85f), maxLines = 3, overflow = TextOverflow.Ellipsis) }
                Spacer(Modifier.height(2.dp))
                val playable = concert.available && concert.playlist.isNotEmpty()
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                    if (resume != null) {
                        PillButton(
                            stringResource(R.string.resume_at, clock(resume.seconds + concert.playlist.take(resume.fileIndex).sumOf { it.durationSeconds ?: 0.0 })),
                            onClick = { onPlay(resume) },
                            icon = Icons.Play,
                            primary = true,
                            enabled = playable,
                            modifier = if (playable) Modifier.focusRequester(first) else Modifier,
                        )
                        PillButton(stringResource(R.string.start_over), onClick = onStartOver, icon = Icons.Previous, enabled = playable)
                    } else {
                        PillButton(
                            stringResource(R.string.play),
                            onClick = { onPlay(null) },
                            icon = Icons.Play,
                            primary = true,
                            enabled = playable,
                            modifier = if (playable) Modifier.focusRequester(first) else Modifier,
                        )
                        if (concert.progress?.watched == true) {
                            PillButton(stringResource(R.string.mark_unwatched), onClick = onMarkUnwatched, icon = Icons.Check)
                        }
                    }
                    PillButton(
                        stringResource(if (inList) R.string.in_my_list else R.string.add_to_my_list),
                        icon = if (inList) Icons.Check else Icons.Plus,
                        onClick = {
                            val next = !inList
                            inList = next
                            listError = false
                            scope.launch {
                                if (!onToggleList(next)) {
                                    inList = !next
                                    listError = true
                                }
                            }
                        },
                        modifier = if (playable) Modifier else Modifier.focusRequester(first),
                    )
                }
                // From the NAS copy, an unavailable concert is one whose files aren't on the NAS (spec 003).
                val fromNas = LocalBackend.current.api is app.concertvault.tv.data.nas.NasSource
                if (!concert.available) Text(stringResource(if (fromNas) R.string.nas_not_on_nas else R.string.concert_unavailable), style = MaterialTheme.typography.bodyMedium, color = Palette.Error)
                if (listError) Text(stringResource(R.string.my_list_failed), style = MaterialTheme.typography.bodyMedium, color = Palette.Error)
            }

            if (songs.isNotEmpty()) {
                Spacer(Modifier.weight(1f))
                Row(Modifier.padding(start = 48.dp, bottom = 6.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(stringResource(R.string.setlist), style = MaterialTheme.typography.titleSmall)
                    Text(stringResource(R.string.songs_count, songs.size), style = MaterialTheme.typography.labelMedium, color = Palette.TextMuted)
                }
                LazyRow(contentPadding = PaddingValues(horizontal = 48.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                    items(songs, key = { it.number }) { song ->
                        SongCard(song, start = (offsets.getOrNull(song.fileIndex) ?: 0.0) + song.startSeconds, enabled = concert.available, preview = { SongPreview(songs, song, concert.playlist, it) }) { onPlay(song.startAt()) }
                    }
                }
            }
        }
    }
}

@Composable
private fun SongCard(song: Song, start: Double, enabled: Boolean, preview: @Composable (Modifier) -> Unit, onClick: () -> Unit) {
    // Just the frame: the title and time sit on a black-to-clear gradient over its lower part.
    Surface(
        onClick = onClick,
        enabled = enabled,
        modifier = Modifier.width(160.dp).height(90.dp),
        shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(10.dp)),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1.06f),
        border = ClickableSurfaceDefaults.border(focusedBorder = Border(BorderStroke(2.dp, Color.White), shape = RoundedCornerShape(10.dp))),
        colors = ClickableSurfaceDefaults.colors(
            containerColor = Color.Black,
            focusedContainerColor = Color.Black,
            contentColor = Color.White,
            focusedContentColor = Color.White,
        ),
    ) {
        Box(Modifier.fillMaxSize()) {
            preview(Modifier.fillMaxSize())
            Box(Modifier.fillMaxSize().background(Brush.verticalGradient(0.35f to Color.Transparent, 1f to Color.Black.copy(alpha = 0.9f))))
            Column(Modifier.align(Alignment.BottomStart).fillMaxWidth().padding(horizontal = 8.dp, vertical = 6.dp), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                Text(song.title, style = MaterialTheme.typography.labelMedium.copy(fontSize = 11.sp), maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(
                    "${song.number} · ${clock(start)}",
                    style = MaterialTheme.typography.labelSmall.copy(fontFeatureSettings = "tnum"),
                    color = Color.White.copy(alpha = 0.7f),
                )
            }
        }
    }
}
