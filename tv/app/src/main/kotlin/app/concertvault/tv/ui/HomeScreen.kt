package app.concertvault.tv.ui

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.BringIntoViewSpec
import androidx.compose.foundation.gestures.LocalBringIntoViewSpec
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.tv.material3.Button
import androidx.tv.material3.ButtonDefaults
import androidx.tv.material3.ClickableSurfaceDefaults
import androidx.tv.material3.Icon
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.OutlinedButton
import androidx.tv.material3.Surface
import androidx.tv.material3.Text
import app.concertvault.tv.R
import app.concertvault.tv.data.ConcertDetail
import app.concertvault.tv.data.ConcertSummary
import app.concertvault.tv.data.Home
import app.concertvault.tv.ui.theme.Palette
import coil3.compose.AsyncImage
import kotlinx.coroutines.delay

/** Scroll positions and the last focused card, kept by the caller so Back returns to the same spot. */
class HomeState {
    val column = LazyListState()
    val rows = mutableMapOf<String, LazyListState>()
    /** "shelfId/concertId" of the card that opened a concert. */
    var lastFocus: String? = null
    /** The concert the top of the screen describes; null = the featured one. */
    var focused by mutableStateOf<ConcertSummary?>(null)
}

/** What the top of Home shows: the featured concert or the focused card. */
private data class Spotlight(
    val key: String,
    val artist: String?,
    val logo: String?,
    val show: String?,
    val meta: String,
    val quality: String?,
    val duration: Double?,
    val plot: String?,
    val backdrop: String?,
    val inMyList: Boolean,
)

private fun ConcertDetail.spotlight() = Spotlight(id, artist, logo, show, metaLine, quality, durationSeconds, plot, backdrop, inMyList)
private fun ConcertSummary.spotlight() = Spotlight(id, artist, logo, show, metaLine, quality, durationSeconds, null, backdrop, inMyList)

/**
 * Scrolls the focused card's row to the top of the list, so rows rise into place under the
 * spotlight; [leading] keeps the row's title (above the card) in view.
 */
@OptIn(ExperimentalFoundationApi::class)
private fun rowToTop(leading: Float) = object : BringIntoViewSpec {
    override fun calculateScrollDistance(offset: Float, size: Float, containerSize: Float): Float = offset - leading
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
fun HomeScreen(
    home: Home,
    state: HomeState,
    onOpen: (id: String) -> Unit,
    onPlay: (ConcertDetail) -> Unit,
    onSearch: () -> Unit,
    onSettings: () -> Unit,
) {
    val backend = LocalBackend.current
    val featured = home.featured
    val restore = remember { FocusRequester() }
    val play = remember { FocusRequester() }
    val restoreKey = state.lastFocus
    val spotlight = state.focused?.spotlight() ?: featured?.spotlight()

    // The backdrop follows focus after a short pause, so scrolling a row doesn't flash every image.
    var backdrop by remember { mutableStateOf(spotlight?.backdrop) }
    LaunchedEffect(spotlight?.backdrop) {
        delay(300)
        backdrop = spotlight?.backdrop
    }

    LaunchedEffect(Unit) {
        runCatching { if (restoreKey != null) restore.requestFocus() else play.requestFocus() }
    }

    Box(Modifier.fillMaxSize()) {
        Crossfade(backdrop, animationSpec = tween(600), label = "backdrop") { url ->
            if (url != null) {
                AsyncImage(
                    model = backend.api.resolve(url),
                    imageLoader = backend.images,
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize(),
                )
            }
        }
        Box(Modifier.fillMaxSize().background(Brush.horizontalGradient(0f to Palette.Background.copy(alpha = 0.95f), 0.55f to Palette.Background.copy(alpha = 0.35f), 1f to Palette.Background.copy(alpha = 0.1f))))
        Box(Modifier.fillMaxSize().background(Brush.verticalGradient(0.35f to Palette.Background.copy(alpha = 0f), 0.62f to Palette.Background.copy(alpha = 0.85f), 1f to Palette.Background)))

        Column(Modifier.fillMaxSize()) {
            Row(Modifier.fillMaxWidth().padding(start = 48.dp, end = 40.dp, top = 20.dp), horizontalArrangement = Arrangement.End, verticalAlignment = Alignment.CenterVertically) {
                TopIcon(Icons.Search, stringResource(R.string.search_title), onSearch)
                TopIcon(Icons.Settings, stringResource(R.string.settings_title), onSettings)
            }
            Box(Modifier.fillMaxWidth().height(206.dp).padding(start = 48.dp, bottom = 14.dp)) {
                AnimatedContent(spotlight, transitionSpec = { fadeIn(tween(250)) togetherWith fadeOut(tween(150)) }, contentKey = { it?.key }, label = "spotlight") { s ->
                    if (s != null) SpotlightInfo(s)
                }
            }
            val rowSpec = LocalBringIntoViewSpec.current
            val leading = with(LocalDensity.current) { 46.dp.toPx() }
            val toTop = remember(leading) { rowToTop(leading) }
            CompositionLocalProvider(LocalBringIntoViewSpec provides toTop) {
                LazyColumn(
                    state = state.column,
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(top = 8.dp, bottom = 240.dp),
                    verticalArrangement = Arrangement.spacedBy(30.dp),
                ) {
                    if (featured != null) {
                        item(key = "featured") {
                            Row(Modifier.padding(start = 48.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                PillButton(
                                    stringResource(R.string.play),
                                    onClick = { onPlay(featured) },
                                    icon = Icons.Play,
                                    primary = true,
                                    enabled = featured.available,
                                    modifier = Modifier.focusRequester(play).onFocusChanged { if (it.hasFocus) state.focused = null },
                                )
                                PillButton(
                                    stringResource(R.string.more_info),
                                    onClick = { onOpen(featured.id) },
                                    modifier = Modifier.onFocusChanged { if (it.hasFocus) state.focused = null },
                                )
                            }
                        }
                    }
                    items(home.shelves, key = { it.id }) { shelf ->
                        val rowState = state.rows.getOrPut(shelf.id) { LazyListState() }
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text(shelf.title, style = MaterialTheme.typography.titleMedium, color = Palette.Text, modifier = Modifier.padding(start = 48.dp))
                            CompositionLocalProvider(LocalBringIntoViewSpec provides rowSpec) {
                                LazyRow(
                                    state = rowState,
                                    contentPadding = PaddingValues(horizontal = 48.dp, vertical = 12.dp),
                                    horizontalArrangement = Arrangement.spacedBy(22.dp),
                                ) {
                                    items(shelf.items, key = { it.id }) { concert ->
                                        val key = "${shelf.id}/${concert.id}"
                                        PosterCard(
                                            concert = concert,
                                            width = 96.dp,
                                            showCaption = false,
                                            onFocus = { state.focused = concert },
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
        }
    }
}

@Composable
private fun SpotlightInfo(s: Spotlight) {
    Column(Modifier.width(560.dp).fillMaxSize(), verticalArrangement = Arrangement.spacedBy(8.dp, Alignment.Bottom)) {
        BandTitle(s.artist, s.logo, maxWidth = 260.dp, maxHeight = 72.dp)
        s.show?.let { Text(it, style = MaterialTheme.typography.titleLarge, maxLines = 1, overflow = TextOverflow.Ellipsis) }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            if (s.meta.isNotBlank()) Text(s.meta, style = MaterialTheme.typography.bodyMedium, color = Palette.TextMuted, maxLines = 1, overflow = TextOverflow.Ellipsis)
            durationLabel(s.duration)?.let { Chip(it) }
            s.quality?.let { Chip(it, strong = true) }
            if (s.inMyList) Chip(stringResource(R.string.on_my_list))
        }
        s.plot?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = Palette.TextMuted, maxLines = 2, overflow = TextOverflow.Ellipsis) }
    }
}

@Composable
private fun TopIcon(icon: ImageVector, label: String, onClick: () -> Unit) {
    Surface(
        onClick = onClick,
        shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(50)),
        colors = ClickableSurfaceDefaults.colors(
            containerColor = Palette.Background.copy(alpha = 0f),
            focusedContainerColor = Palette.Text,
            contentColor = Palette.Text,
            focusedContentColor = Palette.Background,
        ),
    ) {
        Icon(icon, contentDescription = label, modifier = Modifier.padding(10.dp).size(20.dp))
    }
}

/** "2 h 05 min" / "47 min"; null when unknown. */
fun durationLabel(seconds: Double?): String? {
    if (seconds == null || seconds <= 0) return null
    val minutes = (seconds / 60).toInt()
    return if (minutes >= 60) "${minutes / 60} h ${String.format(java.util.Locale.ROOT, "%02d", minutes % 60)} min" else "$minutes min"
}
