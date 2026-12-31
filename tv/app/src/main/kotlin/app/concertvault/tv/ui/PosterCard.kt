package app.concertvault.tv.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.ui.res.stringResource
import app.concertvault.tv.R
import kotlinx.coroutines.launch
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.tv.material3.Icon
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.tv.material3.Glow
import androidx.tv.material3.Border
import androidx.tv.material3.Card
import androidx.tv.material3.CardDefaults
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Text
import app.concertvault.tv.data.ConcertSummary
import app.concertvault.tv.ui.theme.Palette
import coil3.compose.AsyncImage

private val shape = RoundedCornerShape(8.dp)

/** 2:3 poster with the artist and show under it; grows and gets a light ring when focused. */
@Composable
fun PosterCard(
    original: ConcertSummary,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    width: Dp = 104.dp,
    showCaption: Boolean = true,
    onFocus: () -> Unit = {},
    /** A song this card plays from (search by song): shown under the caption. */
    song: String? = null,
    onLongClick: (() -> Unit)? = null,
) {
    val backend = LocalBackend.current
    // Holding OK: mark watched / unwatched (shown here at once, before the page reloads).
    val setWatched = LocalSetWatched.current
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    var marked by androidx.compose.runtime.remember(original.id) { androidx.compose.runtime.mutableStateOf<Boolean?>(null) }
    var menu by androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf(false) }
    val concert = original.markedWatched(marked)
    if (menu && setWatched != null) {
        val watched = concert.progress?.watched == true
        WatchedMenu(watched, onToggle = {
            menu = false
            marked = !watched
            scope.launch { if (!setWatched(original, !watched)) marked = null }
        }, onDismiss = { menu = false })
    }
    Column(modifier.width(width), verticalArrangement = Arrangement.spacedBy(3.dp)) {
        Card(
            onClick = onClick,
            onLongClick = onLongClick ?: setWatched?.let { { menu = true } },
            modifier = Modifier.fillMaxWidth().aspectRatio(2f / 3f).onFocusChanged { if (it.isFocused) onFocus() },
            glow = CardDefaults.glow(focusedGlow = Glow(elevationColor = parseColor(concert.color) ?: Palette.Accent, elevation = 12.dp)),
            shape = CardDefaults.shape(shape),
            scale = CardDefaults.scale(focusedScale = 1.1f),
            border = CardDefaults.border(focusedBorder = Border(BorderStroke(2.dp, Palette.Text), shape = shape)),
            colors = CardDefaults.colors(containerColor = parseColor(concert.color) ?: Palette.SurfaceRaised),
        ) {
            Box(Modifier.fillMaxSize()) {
                if (concert.poster != null) {
                    AsyncImage(
                        model = backend.api.resolve(concert.poster),
                        imageLoader = backend.images,
                        contentDescription = null,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize(),
                    )
                } else {
                    // No poster: drawn from the artist, the show and the year (spec 005 T030), over the band's
                    // background when a lookup found one, so the row isn't all plain colours.
                    concert.backdrop?.let {
                        AsyncImage(
                            model = backend.api.resolve(it),
                            imageLoader = backend.images,
                            contentDescription = null,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.fillMaxSize(),
                        )
                    }
                    GeneratedPoster(concert.artist, concert.show, concert.date?.take(4), overImage = concert.backdrop != null)
                }
                if (concert.inMyList) {
                    Box(
                        Modifier.align(Alignment.TopStart).padding(4.dp).size(22.dp).background(Palette.Accent, CircleShape),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(Icons.CheckBold, contentDescription = null, tint = Palette.Text, modifier = Modifier.size(14.dp))
                    }
                }
                val progress = concert.progress
                if (progress?.watched == true) {
                    // Watched: a full bar along the bottom, a check after the name.
                    Box(Modifier.align(Alignment.BottomCenter).fillMaxWidth().height(4.dp).background(Palette.Progress))
                } else if (progress != null && (progress.durationSeconds ?: 0.0) > 0) {
                    val share = (progress.playedSeconds / (progress.durationSeconds ?: 1.0)).toFloat().coerceIn(0f, 1f)
                    Box(Modifier.align(Alignment.BottomCenter).fillMaxWidth().height(4.dp).background(Palette.Background.copy(alpha = 0.6f))) {
                        Box(Modifier.fillMaxHeight().fillMaxWidth(share).background(Palette.Progress))
                    }
                }
                // "HD", and "CC" when the film has subtitles the player can show.
                if (concert.quality != null || concert.subtitles) Row(Modifier.align(Alignment.BottomStart).padding(4.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    concert.quality?.let { ResolutionChip(it, small = true) }
                    if (concert.subtitles) {
                        Text(
                            stringResource(R.string.closed_captions),
                            style = MaterialTheme.typography.labelSmall,
                            color = Palette.Text,
                            modifier = Modifier.background(Palette.Background.copy(alpha = 0.7f), RoundedCornerShape(4.dp)).padding(horizontal = 4.dp, vertical = 1.dp),
                        )
                    }
                }
            }
        }
        if (!showCaption) return@Column
        val (head, under) = headline(concert.artist, concert.show)
        Row(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(head ?: "", style = MaterialTheme.typography.labelLarge, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
            if (concert.progress?.watched == true) Icon(Icons.Check, contentDescription = stringResource(R.string.watched), tint = Palette.Accent, modifier = Modifier.size(12.dp))
        }
        Text(
            listOfNotNull(concert.date?.take(4), under).joinToString(" · "),
            style = MaterialTheme.typography.labelSmall,
            color = Palette.TextMuted,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        if (song != null) {
            Text("▶ $song", style = MaterialTheme.typography.labelSmall, color = Palette.Accent, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}
