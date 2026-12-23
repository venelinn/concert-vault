package app.concertvault.tv.player

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Text
import app.concertvault.tv.R
import app.concertvault.tv.ui.LocalBackend
import app.concertvault.tv.ui.theme.Palette
import coil3.compose.AsyncImage

private val CardShape = RoundedCornerShape(14.dp)

/**
 * Play next: the concert that starts when this one ends, with the seconds left and the keys
 * (OK plays it now, Back cancels). A thin bar along the bottom empties as the seconds run out.
 */
@Composable
fun UpNextCard(next: UpNext, secondsLeft: Int, fraction: Float, modifier: Modifier = Modifier) {
    val backend = LocalBackend.current
    Column(
        modifier
            .width(280.dp)
            .clip(CardShape)
            .background(Color.Black.copy(alpha = 0.78f))
            .border(1.dp, Palette.Text.copy(alpha = 0.18f), CardShape),
    ) {
        Box(Modifier.fillMaxWidth().aspectRatio(16f / 9f).background(Palette.Surface)) {
            next.backdrop?.let { url ->
                AsyncImage(
                    model = backend.api.resolve(url),
                    imageLoader = backend.images,
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize(),
                )
            }
            Box(Modifier.fillMaxSize().background(Brush.verticalGradient(0.35f to Color.Transparent, 1f to Color.Black.copy(alpha = 0.85f))))
            next.logo?.let { url ->
                AsyncImage(
                    model = backend.api.resolve(url),
                    imageLoader = backend.images,
                    contentDescription = next.artist,
                    contentScale = ContentScale.Fit,
                    alignment = Alignment.BottomStart,
                    modifier = Modifier.align(Alignment.BottomStart).padding(10.dp).width(120.dp).heightIn(max = 40.dp),
                )
            } ?: Text(
                next.artist.orEmpty(),
                style = MaterialTheme.typography.titleSmall,
                color = Palette.Text,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.align(Alignment.BottomStart).padding(10.dp),
            )
            Text(
                stringResource(R.string.up_next).uppercase(),
                style = MaterialTheme.typography.labelSmall,
                color = Palette.Accent,
                modifier = Modifier.align(Alignment.TopStart).background(Color.Black.copy(alpha = 0.55f), RoundedCornerShape(bottomEnd = 10.dp)).padding(horizontal = 10.dp, vertical = 4.dp),
            )
        }
        // The countdown, emptying from right to left.
        Box(Modifier.fillMaxWidth().height(3.dp).background(Palette.Text.copy(alpha = 0.15f))) {
            Box(Modifier.fillMaxWidth(fraction.coerceIn(0f, 1f)).height(3.dp).background(Palette.Accent))
        }
        Column(Modifier.padding(horizontal = 12.dp, vertical = 10.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            next.title?.let { Text(it, style = MaterialTheme.typography.titleSmall, color = Palette.Text, maxLines = 1, overflow = TextOverflow.Ellipsis) }
            if (next.meta.isNotBlank()) Text(next.meta, style = MaterialTheme.typography.labelSmall, color = Palette.TextMuted, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(stringResource(R.string.up_next_in, secondsLeft), style = MaterialTheme.typography.bodySmall, color = Palette.Text, modifier = Modifier.padding(top = 4.dp))
            Text(stringResource(R.string.up_next_keys), style = MaterialTheme.typography.labelSmall, color = Palette.TextMuted)
        }
    }
}
