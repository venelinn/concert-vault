package app.concertvault.tv.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
    concert: ConcertSummary,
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
    Column(modifier.width(width), verticalArrangement = Arrangement.spacedBy(3.dp)) {
        Card(
            onClick = onClick,
            onLongClick = onLongClick,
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
                    // No artwork: the artist's name on a plain card, like the web's generated poster.
                    Text(
                        concert.artist ?: concert.show ?: "",
                        style = MaterialTheme.typography.labelLarge,
                        modifier = Modifier.align(Alignment.Center).padding(8.dp),
                    )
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
                    Icon(
                        Icons.Check,
                        contentDescription = null,
                        tint = Palette.Background,
                        modifier = Modifier.align(Alignment.TopEnd).padding(4.dp).background(Palette.Text, RoundedCornerShape(50)).padding(3.dp).size(10.dp),
                    )
                } else if (progress != null && (progress.durationSeconds ?: 0.0) > 0) {
                    val share = (progress.playedSeconds / (progress.durationSeconds ?: 1.0)).toFloat().coerceIn(0f, 1f)
                    Box(Modifier.align(Alignment.BottomCenter).fillMaxWidth().height(4.dp).background(Palette.Background.copy(alpha = 0.6f))) {
                        Box(Modifier.fillMaxHeight().fillMaxWidth(share).background(Palette.Progress))
                    }
                }
                concert.quality?.let {
                    Text(
                        it,
                        style = MaterialTheme.typography.labelSmall,
                        color = Palette.Text,
                        modifier = Modifier.align(Alignment.BottomStart).padding(4.dp)
                            .background(Palette.Background.copy(alpha = 0.7f), RoundedCornerShape(4.dp)).padding(horizontal = 4.dp, vertical = 1.dp),
                    )
                }
            }
        }
        if (!showCaption) return@Column
        Text(concert.artist ?: "", style = MaterialTheme.typography.labelLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
        Text(
            listOfNotNull(concert.date?.take(4), concert.show).joinToString(" · "),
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
