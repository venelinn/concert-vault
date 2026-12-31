package app.concertvault.tv.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Text
import app.concertvault.tv.ui.theme.Palette

/**
 * A poster drawn for a concert without artwork (spec 005 T030; most downloaded concerts have none): a dark
 * gradient in a hue taken from the artist's name, so a band keeps its colour everywhere, with the artist,
 * the show and the year. Nothing is written to disk.
 */
@Composable
fun GeneratedPoster(
    artist: String?,
    show: String?,
    year: String?,
    modifier: Modifier = Modifier,
    textless: Boolean = false,
    /** Drawn over a picture (the band's background): only a shade that keeps the text readable, no colours. */
    overImage: Boolean = false,
) {
    val key = (artist ?: show ?: "").lowercase()
    val hue = ((key.hashCode() % 360) + 360) % 360f
    val top = Color.hsv(hue, 0.45f, 0.34f)
    val bottom = Color.hsv((hue + 28f) % 360f, 0.55f, 0.12f)
    val fill = if (overImage) {
        Brush.verticalGradient(0f to Color.Black.copy(alpha = 0.78f), 0.45f to Color.Black.copy(alpha = 0.25f), 1f to Color.Black.copy(alpha = 0.6f))
    } else {
        Brush.verticalGradient(listOf(top, bottom))
    }
    Box(modifier.fillMaxSize().background(fill)) {
        // Behind a wide card that prints its own text: only the colours.
        if (textless) return@Box
        Column(Modifier.fillMaxSize().padding(10.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            // A thin accent line, as on a printed poster.
            Box(Modifier.width(18.dp).height(2.dp).background(Palette.Accent))
            Text(
                artist ?: show ?: "",
                style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold),
                color = Palette.Text,
                maxLines = 4,
                overflow = TextOverflow.Ellipsis,
            )
            if (artist != null && show != null) {
                Text(show, style = MaterialTheme.typography.labelSmall, color = Palette.Text.copy(alpha = 0.75f), maxLines = 3, overflow = TextOverflow.Ellipsis)
            }
        }
        year?.let {
            Text(it, style = MaterialTheme.typography.labelMedium, color = Palette.Text.copy(alpha = 0.6f), modifier = Modifier.align(Alignment.BottomEnd).padding(10.dp))
        }
    }
}
