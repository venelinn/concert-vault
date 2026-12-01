package app.concertvault.tv.ui

import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import androidx.tv.material3.Border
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
import androidx.compose.foundation.layout.fillMaxHeight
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
    /** "1 h 18 min left" for a concert in progress. */
    val left: Double?,
    val share: Float?,
)

private fun leftOf(p: app.concertvault.tv.data.Progress?, total: Double?): Pair<Double, Float>? {
    val d = p?.durationSeconds ?: total ?: return null
    if (p == null || p.watched || d <= 0 || p.playedSeconds <= 0) return null
    return (d - p.playedSeconds).coerceAtLeast(0.0) to (p.playedSeconds / d).toFloat().coerceIn(0f, 1f)
}

private fun ConcertDetail.spotlight() = leftOf(progress, durationSeconds).let { Spotlight(id, artist, logo, show, metaLine, quality, durationSeconds, plot, backdrop, inMyList, it?.first, it?.second) }
private fun ConcertSummary.spotlight() = leftOf(progress, durationSeconds).let { Spotlight(id, artist, logo, show, metaLine, quality, durationSeconds, null, backdrop, inMyList, it?.first, it?.second) }

/**
 * Scrolls the focused card's row to the top of the list, so rows rise into place under the
 * spotlight; [leading] keeps the row's title (above the card) in view.
 */
@OptIn(ExperimentalFoundationApi::class)
private fun rowToTop(leading: Float) = object : BringIntoViewSpec {
    override fun calculateScrollDistance(offset: Float, size: Float, containerSize: Float): Float = offset - leading
}

/**
 * Rows stay still while focus moves along them (Netflix-style) and scroll only when a card, at its
 * open width [need], wouldn't fit between the [pad] margins.
 */
@OptIn(ExperimentalFoundationApi::class)
private fun rowEdges(pad: Float, need: Float) = object : BringIntoViewSpec {
    override fun calculateScrollDistance(offset: Float, size: Float, containerSize: Float): Float {
        val end = offset + maxOf(size, need)
        return when {
            offset < pad -> offset - pad
            end > containerSize - pad -> end - (containerSize - pad)
            else -> 0f
        }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
fun HomeScreen(
    home: Home,
    state: HomeState,
    onOpen: (id: String) -> Unit,
    onPlay: (ConcertDetail) -> Unit,
    /** Play (or resume) a row concert straight from its open card. */
    onPlayId: (id: String) -> Unit,
    onToggleList: suspend (id: String, inList: Boolean) -> Boolean,
    onSearch: () -> Unit,
    onConcerts: () -> Unit,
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
        // In the rows the open card carries the picture; the full-screen backdrop steps back.
        val dim by animateFloatAsState(if (state.focused == null) 0f else 0.6f, tween(450), label = "dim")
        Box(Modifier.fillMaxSize().graphicsLayer { alpha = dim }.background(Palette.Background))

        Column(Modifier.fillMaxSize()) {
            TopNav(onConcerts = onConcerts, onSettings = onSettings, onSearch = onSearch)
            // The spotlight shows while the featured buttons have focus; in the rows the focused card
            // opens up with its own details, so the spotlight folds away and the rows rise.
            val heroHeight by animateDpAsState(if (state.focused == null) 206.dp else 0.dp, tween(450), label = "hero")
            Box(Modifier.fillMaxWidth().height(heroHeight).clipToBounds().padding(start = 48.dp, bottom = 14.dp)) {
                AnimatedContent(spotlight, transitionSpec = { fadeIn(tween(250)) togetherWith fadeOut(tween(150)) }, contentKey = { it?.key }, label = "spotlight") { s ->
                    if (s != null) SpotlightInfo(s, featured = state.focused == null && s.key == featured?.id)
                }
            }
            val density = LocalDensity.current
            val rowSpec = remember(density) { with(density) { rowEdges(pad = 48.dp.toPx(), need = ShelfOpenWidth.toPx()) } }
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
                                    // Full width even for a short row, so an open card isn't clipped at the last poster.
                                    modifier = Modifier.fillMaxWidth(),
                                    contentPadding = PaddingValues(horizontal = 48.dp, vertical = 12.dp),
                                    horizontalArrangement = Arrangement.spacedBy(18.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    items(shelf.items, key = { it.id }) { concert ->
                                        val key = "${shelf.id}/${concert.id}"
                                        ShelfCard(
                                            concert = concert,
                                            onFocus = { state.focused = concert },
                                            onClick = {
                                                state.lastFocus = key
                                                onOpen(concert.id)
                                            },
                                            onPlay = {
                                                state.lastFocus = key
                                                onPlayId(concert.id)
                                            },
                                            onToggleList = { inList -> onToggleList(concert.id, inList) },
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
private fun SpotlightInfo(s: Spotlight, featured: Boolean) {
    Column(Modifier.width(560.dp).fillMaxSize(), verticalArrangement = Arrangement.spacedBy(8.dp, Alignment.Bottom)) {
        if (featured) {
            Text(
                stringResource(R.string.featured_tonight).uppercase(),
                style = MaterialTheme.typography.labelSmall.copy(letterSpacing = 1.2.sp, fontWeight = FontWeight.SemiBold),
                color = Palette.Accent,
            )
        }
        BandTitle(s.artist, s.logo, maxWidth = 260.dp, maxHeight = 72.dp)
        s.show?.let { Text(it, style = MaterialTheme.typography.titleLarge, maxLines = 1, overflow = TextOverflow.Ellipsis) }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            if (s.meta.isNotBlank()) Text(s.meta, style = MaterialTheme.typography.bodyMedium, color = Palette.TextMuted, maxLines = 1, overflow = TextOverflow.Ellipsis)
            durationLabel(s.duration)?.let { Chip(it) }
            s.quality?.let { Chip(it, strong = true) }
            if (s.inMyList) Chip(stringResource(R.string.on_my_list))
        }
        if (s.left != null && s.share != null) {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.width(140.dp).height(3.dp).background(Palette.Text.copy(alpha = 0.25f), RoundedCornerShape(2.dp))) {
                    Box(Modifier.fillMaxHeight().fillMaxWidth(s.share).background(Palette.Accent, RoundedCornerShape(2.dp)))
                }
                durationLabel(s.left)?.let { Text(stringResource(R.string.time_left, it), style = MaterialTheme.typography.labelMedium, color = Palette.TextMuted) }
            }
        }
        s.plot?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = Palette.TextMuted, maxLines = 2, overflow = TextOverflow.Ellipsis) }
    }
}

/**
 * The web's header on TV: the brand on the left, Home · Concerts · Settings in the middle, a
 * search pill on the right. Home is the current page.
 */
@Composable
private fun TopNav(onConcerts: () -> Unit, onSettings: () -> Unit, onSearch: () -> Unit) {
    Box(Modifier.fillMaxWidth().padding(start = 48.dp, end = 48.dp, top = 18.dp)) {
        Row(Modifier.align(Alignment.CenterStart), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            BrandMark(Modifier.size(22.dp))
            Text(
                buildAnnotatedString {
                    withStyle(SpanStyle(color = Palette.Text)) { append("Concert ") }
                    withStyle(SpanStyle(color = Palette.Accent)) { append("Vault") }
                },
                style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold),
            )
        }
        Row(Modifier.align(Alignment.Center), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            NavTab(stringResource(R.string.nav_home), selected = true) {}
            NavTab(stringResource(R.string.nav_concerts), onClick = onConcerts)
        }
        Row(Modifier.align(Alignment.CenterEnd), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            NavIcon(Icons.Search, stringResource(R.string.search_title), onSearch)
            NavIcon(Icons.Settings, stringResource(R.string.settings_title), onSettings)
        }
    }
}

@Composable
private fun NavIcon(icon: ImageVector, label: String, onClick: () -> Unit) {
    Surface(
        onClick = onClick,
        shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(50)),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1f),
        colors = ClickableSurfaceDefaults.colors(
            containerColor = Color.Transparent,
            focusedContainerColor = Palette.Text,
            contentColor = Palette.Text,
            focusedContentColor = Palette.Background,
        ),
    ) {
        Icon(icon, contentDescription = label, modifier = Modifier.padding(8.dp).size(18.dp))
    }
}

@Composable
private fun NavTab(label: String, selected: Boolean = false, onClick: () -> Unit) {
    Surface(
        onClick = onClick,
        shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(50)),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1f),
        colors = ClickableSurfaceDefaults.colors(
            containerColor = if (selected) Palette.Text.copy(alpha = 0.14f) else Color.Transparent,
            focusedContainerColor = Palette.Text,
            contentColor = if (selected) Palette.Text else Palette.TextMuted,
            focusedContentColor = Palette.Background,
        ),
    ) {
        Text(label, style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold), modifier = Modifier.padding(horizontal = 14.dp, vertical = 7.dp))
    }
}

/** The app's mark, small: a ring with a red disc and a play triangle (as in the web header). */
@Composable
private fun BrandMark(modifier: Modifier = Modifier) {
    Canvas(modifier) {
        val r = size.minDimension / 2
        drawCircle(Color.White, radius = r - 1.dp.toPx(), style = Stroke(1.6.dp.toPx()))
        drawCircle(Palette.Accent, radius = r * 0.5f)
        val c = center
        val t = r * 0.22f
        drawPath(Path().apply { moveTo(c.x - t * 0.7f, c.y - t); lineTo(c.x + t, c.y); lineTo(c.x - t * 0.7f, c.y + t); close() }, Color.White)
    }
}

/** "2 h 05 min" / "47 min"; null when unknown. */
fun durationLabel(seconds: Double?): String? {
    if (seconds == null || seconds <= 0) return null
    val minutes = (seconds / 60).toInt()
    return if (minutes >= 60) "${minutes / 60} h ${String.format(java.util.Locale.ROOT, "%02d", minutes % 60)} min" else "$minutes min"
}
