package app.concertvault.tv.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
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
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.tv.material3.Button
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.OutlinedButton
import androidx.tv.material3.Text
import app.concertvault.tv.R
import app.concertvault.tv.data.ConcertDetail
import app.concertvault.tv.ui.theme.Palette
import coil3.compose.AsyncImage
import kotlinx.coroutines.launch

/**
 * A concert's page: backdrop, details, Play and the My list toggle. [onToggleList] saves on the Mac
 * and returns false if that failed (the toggle then flips back).
 */
@Composable
fun ConcertScreen(
    concert: ConcertDetail,
    onPlay: () -> Unit,
    onToggleList: suspend (inList: Boolean) -> Boolean,
) {
    val backend = LocalBackend.current
    val scope = rememberCoroutineScope()
    var inList by remember(concert.id) { mutableStateOf(concert.inMyList) }
    var listError by remember { mutableStateOf(false) }
    val first = remember { FocusRequester() }
    LaunchedEffect(concert.id) { runCatching { first.requestFocus() } }

    Box(Modifier.fillMaxSize()) {
        concert.backdrop?.let { url ->
            AsyncImage(
                model = backend.api.resolve(url),
                imageLoader = backend.images,
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize(),
            )
        }
        // Darken towards the text so it stays readable on any image.
        Box(
            Modifier.fillMaxSize().background(
                Brush.horizontalGradient(0f to Palette.Background, 0.5f to Palette.Background.copy(alpha = 0.85f), 1f to Palette.Background.copy(alpha = 0.2f)),
            ),
        )
        Column(
            Modifier.align(Alignment.CenterStart).padding(start = 48.dp).width(520.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text(concert.artist ?: "", style = MaterialTheme.typography.headlineLarge, maxLines = 2, overflow = TextOverflow.Ellipsis)
            concert.show?.let { Text(it, style = MaterialTheme.typography.titleLarge, maxLines = 2, overflow = TextOverflow.Ellipsis) }
            Text(
                listOfNotNull(concert.metaLine.ifBlank { null }, durationLabel(concert.durationSeconds), concert.quality).joinToString(" · "),
                style = MaterialTheme.typography.bodyLarge,
                color = Palette.TextMuted,
            )
            if (concert.formatLabel.isNotBlank()) {
                Text(concert.formatLabel, style = MaterialTheme.typography.bodyMedium, color = Palette.TextMuted)
            }
            concert.plot?.let {
                Text(it, style = MaterialTheme.typography.bodyMedium, maxLines = 5, overflow = TextOverflow.Ellipsis)
            }
            Spacer(Modifier.height(4.dp))
            val playable = concert.available && concert.playlist.isNotEmpty()
            Row(horizontalArrangement = Arrangement.spacedBy(16.dp), verticalAlignment = Alignment.CenterVertically) {
                Button(onClick = onPlay, enabled = playable, modifier = if (playable) Modifier.focusRequester(first) else Modifier) {
                    Text(stringResource(R.string.play))
                }
                OutlinedButton(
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
                ) {
                    Text(stringResource(if (inList) R.string.in_my_list else R.string.add_to_my_list))
                }
            }
            if (!concert.available) {
                Text(stringResource(R.string.concert_unavailable), style = MaterialTheme.typography.bodyMedium, color = Palette.Error)
            }
            if (listError) {
                Text(stringResource(R.string.my_list_failed), style = MaterialTheme.typography.bodyMedium, color = Palette.Error)
            }
        }
    }
}
