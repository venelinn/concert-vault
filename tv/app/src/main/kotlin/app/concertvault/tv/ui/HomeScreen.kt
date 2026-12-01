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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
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
import app.concertvault.tv.data.ConcertSummary
import app.concertvault.tv.data.Home
import app.concertvault.tv.ui.theme.Palette
import coil3.compose.AsyncImage

/** Scroll positions and the last focused card, kept by the caller so Back returns to the same spot. */
class HomeState {
    val column = LazyListState()
    val rows = mutableMapOf<String, LazyListState>()
    /** "shelfId/concertId" of the card that opened a concert. */
    var lastFocus: String? = null
}

@Composable
fun HomeScreen(
    home: Home,
    state: HomeState,
    onOpen: (id: String) -> Unit,
    onPlay: (ConcertDetail) -> Unit,
    onSettings: () -> Unit,
) {
    val backend = LocalBackend.current
    val featured = home.featured
    val restore = remember { FocusRequester() }
    val play = remember { FocusRequester() }
    val restoreKey = state.lastFocus

    LaunchedEffect(Unit) {
        // Back from a concert: focus the card that opened it; first visit: the featured Play button.
        runCatching { if (restoreKey != null) restore.requestFocus() else play.requestFocus() }
    }

    Box(Modifier.fillMaxSize()) {
        featured?.backdrop?.let { url ->
            AsyncImage(
                model = backend.api.resolve(url),
                imageLoader = backend.images,
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier.align(Alignment.TopEnd).fillMaxWidth(0.72f).height(340.dp),
            )
            // Fade the backdrop into the page on the left and at the bottom.
            Box(
                Modifier.align(Alignment.TopEnd).fillMaxWidth(0.72f).height(340.dp)
                    .background(Brush.horizontalGradient(0f to Palette.Background, 0.45f to Palette.Background.copy(alpha = 0f))),
            )
            Box(
                Modifier.align(Alignment.TopEnd).fillMaxWidth().height(340.dp)
                    .background(Brush.verticalGradient(0.55f to Palette.Background.copy(alpha = 0f), 1f to Palette.Background)),
            )
        }

        LazyColumn(
            state = state.column,
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(bottom = 32.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            item(key = "hero") {
                Hero(featured, playRequester = play, onPlay = onPlay, onOpen = onOpen, onSettings = onSettings)
            }
            items(home.shelves, key = { it.id }) { shelf ->
                val rowState = state.rows.getOrPut(shelf.id) { LazyListState() }
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(shelf.title, style = MaterialTheme.typography.titleMedium, modifier = Modifier.padding(start = 48.dp))
                    LazyRow(
                        state = rowState,
                        contentPadding = PaddingValues(horizontal = 48.dp, vertical = 8.dp),
                        horizontalArrangement = Arrangement.spacedBy(14.dp),
                    ) {
                        items(shelf.items, key = { it.id }) { concert: ConcertSummary ->
                            val key = "${shelf.id}/${concert.id}"
                            PosterCard(
                                concert = concert,
                                onClick = {
                                    state.lastFocus = key
                                    onOpen(concert.id)
                                },
                                modifier = if (key == restoreKey) Modifier.focusRequester(restore) else Modifier,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun Hero(
    featured: ConcertDetail?,
    playRequester: FocusRequester,
    onPlay: (ConcertDetail) -> Unit,
    onOpen: (String) -> Unit,
    onSettings: () -> Unit,
) {
    Box(Modifier.fillMaxWidth().height(290.dp).padding(start = 48.dp, end = 48.dp, top = 24.dp)) {
        OutlinedButton(onClick = onSettings, modifier = Modifier.align(Alignment.TopEnd)) {
            Text(stringResource(R.string.settings_title))
        }
        if (featured == null) return@Box
        Column(
            Modifier.align(Alignment.BottomStart).width(500.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Text(featured.artist ?: "", style = MaterialTheme.typography.headlineLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
            featured.show?.let { Text(it, style = MaterialTheme.typography.titleLarge, maxLines = 1, overflow = TextOverflow.Ellipsis) }
            Text(
                listOfNotNull(featured.metaLine.ifBlank { null }, featured.quality, durationLabel(featured.durationSeconds)).joinToString(" · "),
                style = MaterialTheme.typography.bodyMedium,
                color = Palette.TextMuted,
            )
            featured.plot?.let {
                Text(it, style = MaterialTheme.typography.bodySmall, color = Palette.TextMuted, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
            Spacer(Modifier.height(4.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Button(onClick = { onPlay(featured) }, enabled = featured.available, modifier = Modifier.focusRequester(playRequester)) {
                    Text(stringResource(R.string.play))
                }
                OutlinedButton(onClick = { onOpen(featured.id) }) { Text(stringResource(R.string.more_info)) }
            }
        }
    }
}

/** "2 h 05 min" / "47 min"; null when unknown. */
fun durationLabel(seconds: Double?): String? {
    if (seconds == null || seconds <= 0) return null
    val minutes = (seconds / 60).toInt()
    return if (minutes >= 60) "${minutes / 60} h ${String.format(java.util.Locale.ROOT, "%02d", minutes % 60)} min" else "$minutes min"
}
