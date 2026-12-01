package app.concertvault.tv.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.requiredHeight
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEvent
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import app.concertvault.tv.data.Shelf
import kotlinx.coroutines.launch
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.foundation.Canvas
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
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
import androidx.tv.material3.ClickableSurfaceDefaults
import androidx.tv.material3.Icon
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Surface
import androidx.tv.material3.Text
import app.concertvault.tv.R
import app.concertvault.tv.data.ConcertDetail
import app.concertvault.tv.data.ConcertSummary
import app.concertvault.tv.data.Home
import app.concertvault.tv.ui.theme.Palette
import coil3.compose.AsyncImage

/** Where Home was, kept by the caller so Back returns to the same card. */
class HomeState {
    /** The focused rail, or -1 while the featured buttons have focus. */
    var row by mutableIntStateOf(-1)
    val rails = mutableMapOf<String, RailState>()
    /** How far the page has slid up, in px (the focused rail sits under the nav). */
    val y = Animatable(0f)
}

/** The featured concert at the top of Home. */
private data class Spotlight(
    val artist: String?,
    val logo: String?,
    val show: String?,
    val meta: String,
    val quality: String?,
    val duration: Double?,
    val plot: String?,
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

private fun ConcertDetail.spotlight() = leftOf(progress, durationSeconds).let { Spotlight(artist, logo, show, metaLine, quality, durationSeconds, plot, inMyList, it?.first, it?.second) }

private val HeroHeight = 290.dp

/** Pages and rails slide with a critically damped spring: no bounce, and holding a key stays smooth. */
private val slide = spring<Float>(dampingRatio = Spring.DampingRatioNoBouncy, stiffness = 420f)

@Composable
fun HomeScreen(
    home: Home,
    state: HomeState,
    onOpen: (id: String) -> Unit,
    onPlay: (ConcertDetail) -> Unit,
    /** Play (or resume) a rail concert straight from its open card. */
    onPlayId: (id: String) -> Unit,
    onToggleList: suspend (id: String, inList: Boolean) -> Boolean,
    onSearch: () -> Unit,
    onConcerts: () -> Unit,
    onSettings: () -> Unit,
) {
    val backend = LocalBackend.current
    val featured = home.featured
    val shelves = home.shelves
    val scope = rememberCoroutineScope()
    val railsFocus = remember { FocusRequester() }
    val play = remember { FocusRequester() }
    val density = LocalDensity.current
    /** The card button the remote has picked (0 Play, 1 My list, 2 More info), or null. */
    var selected by remember { mutableStateOf<Int?>(null) }
    // My list changes made here, shown before Home reloads.
    val listed = remember { mutableStateMapOf<String, Boolean>() }
    fun inList(c: ConcertSummary) = listed[c.id] ?: c.inMyList
    fun railOf(shelf: Shelf) = state.rails.getOrPut(shelf.id) { RailState() }.also {
        if (it.index > shelf.items.lastIndex) it.index = shelf.items.lastIndex.coerceAtLeast(0)
    }

    if (state.row > shelves.lastIndex) state.row = shelves.lastIndex
    if (featured == null && state.row < 0 && shelves.isNotEmpty()) state.row = 0
    val heroHeight = if (featured != null) HeroHeight else 0.dp
    val target = with(density) { if (state.row < 0) 0f else (heroHeight + RailPitch * state.row).toPx() }
    LaunchedEffect(target) { state.y.animateTo(target, slide) }
    LaunchedEffect(Unit) {
        runCatching { if (state.row >= 0) railsFocus.requestFocus() else play.requestFocus() }
    }

    fun current(): Pair<Shelf, RailState>? = shelves.getOrNull(state.row)?.let { it to railOf(it) }
    fun step(rail: RailState, by: Int, size: Int) {
        val next = (rail.index + by).coerceIn(0, size - 1)
        if (next == rail.index) return
        rail.index = next
        scope.launch { rail.scroll.animateTo(next.toFloat(), slide) }
    }
    fun run(concert: ConcertSummary, button: Int?) {
        when (button) {
            0 -> if (concert.available) onPlayId(concert.id)
            1 -> {
                val next = !inList(concert)
                listed[concert.id] = next
                scope.launch { if (!onToggleList(concert.id, next)) listed[concert.id] = !next }
            }
            else -> onOpen(concert.id)
        }
    }
    fun onKey(e: KeyEvent): Boolean {
        val (shelf, rail) = current() ?: return false
        val concert = shelf.items.getOrNull(rail.index) ?: return false
        val ok = e.key == Key.DirectionCenter || e.key == Key.Enter || e.key == Key.NumPadEnter
        val arrow = e.key == Key.DirectionDown || e.key == Key.DirectionUp || e.key == Key.DirectionLeft || e.key == Key.DirectionRight
        // OK acts on release, like a button; the arrows act on press (and repeat while held).
        if (e.type == KeyEventType.KeyUp) {
            if (ok) run(concert, selected)
            return ok || arrow
        }
        if (e.type != KeyEventType.KeyDown) return false
        val sel = selected
        return when (e.key) {
            Key.DirectionCenter, Key.Enter, Key.NumPadEnter -> true
            Key.DirectionLeft -> { if (sel != null) selected = (sel - 1).coerceAtLeast(0) else step(rail, -1, shelf.items.size); true }
            Key.DirectionRight -> { if (sel != null) selected = (sel + 1).coerceAtMost(2) else step(rail, 1, shelf.items.size); true }
            // Down picks the card's buttons first, then moves on to the next rail.
            Key.DirectionDown -> {
                if (sel == null) selected = 0
                else if (state.row < shelves.lastIndex) { selected = null; state.row++ }
                true
            }
            Key.DirectionUp -> when {
                sel != null -> { selected = null; true }
                state.row > 0 -> { state.row--; true }
                featured != null -> { state.row = -1; runCatching { play.requestFocus() }; true }
                else -> false
            }
            else -> false
        }
    }

    Box(Modifier.fillMaxSize().background(Palette.Background)) {
        // The featured backdrop belongs to the hero: it fades out as the rails come up.
        val heroAlpha by animateFloatAsState(if (state.row < 0) 1f else 0f, tween(400), label = "hero")
        val backdrop = featured?.backdrop
        if (backdrop != null && heroAlpha > 0f) {
            Box(Modifier.fillMaxSize().graphicsLayer { alpha = heroAlpha }) {
                AsyncImage(
                    model = backend.api.resolve(backdrop),
                    imageLoader = backend.images,
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize(),
                )
                Box(Modifier.fillMaxSize().background(Brush.horizontalGradient(0f to Palette.Background.copy(alpha = 0.95f), 0.55f to Palette.Background.copy(alpha = 0.35f), 1f to Palette.Background.copy(alpha = 0.1f))))
                Box(Modifier.fillMaxSize().background(Brush.verticalGradient(0.35f to Palette.Background.copy(alpha = 0f), 0.62f to Palette.Background.copy(alpha = 0.85f), 1f to Palette.Background)))
            }
        }

        Column(Modifier.fillMaxSize()) {
            TopNav(onConcerts = onConcerts, onSettings = onSettings, onSearch = onSearch)
            // The page slides as one layer (no re-layout): the focused rail ends up under the nav.
            Box(Modifier.fillMaxSize().padding(top = 10.dp).clipToBounds()) {
                Column(Modifier.fillMaxWidth().wrapContentHeight(Alignment.Top, unbounded = true).graphicsLayer { translationY = -state.y.value }) {
                    if (featured != null) {
                        Box(Modifier.fillMaxWidth().requiredHeight(HeroHeight).graphicsLayer { alpha = heroAlpha }) {
                            Column(Modifier.padding(start = 48.dp, bottom = 28.dp).fillMaxSize(), verticalArrangement = Arrangement.spacedBy(14.dp, Alignment.Bottom)) {
                                SpotlightInfo(featured.spotlight())
                                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                    PillButton(
                                        stringResource(R.string.play),
                                        onClick = { onPlay(featured) },
                                        icon = Icons.Play,
                                        primary = true,
                                        enabled = featured.available,
                                        modifier = Modifier.focusRequester(play).onFocusChanged { if (it.hasFocus) state.row = -1 },
                                    )
                                    PillButton(
                                        stringResource(R.string.more_info),
                                        onClick = { onOpen(featured.id) },
                                        modifier = Modifier.onFocusChanged { if (it.hasFocus) state.row = -1 },
                                    )
                                }
                            }
                        }
                    }
                    // All rails are one focus target; Home moves between rails and cards itself.
                    Column(
                        Modifier.fillMaxWidth()
                            .focusRequester(railsFocus)
                            .onFocusChanged {
                                if (it.isFocused && state.row < 0) state.row = 0
                                if (!it.isFocused) selected = null
                            }
                            .onPreviewKeyEvent(::onKey)
                            .focusable(),
                    ) {
                        shelves.forEachIndexed { r, shelf ->
                            // Rails far from focus keep their space but aren't composed.
                            val near = r in (state.row - 1)..(state.row + 2)
                            val gone by animateFloatAsState(if (r < state.row) 0f else 1f, tween(300), label = "rail")
                            Box(Modifier.fillMaxWidth().requiredHeight(RailPitch).graphicsLayer { alpha = gone }) {
                                if (near) {
                                    Rail(
                                        shelf = shelf,
                                        rail = railOf(shelf),
                                        active = r == state.row,
                                        selected = if (r == state.row) selected else null,
                                        inList = ::inList,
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

@Composable
private fun SpotlightInfo(s: Spotlight) {
    Column(Modifier.width(560.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(
            stringResource(R.string.featured_tonight).uppercase(),
            style = MaterialTheme.typography.labelSmall.copy(letterSpacing = 1.2.sp, fontWeight = FontWeight.SemiBold),
            color = Palette.Accent,
        )
        BandTitle(s.artist, s.logo, maxWidth = 240.dp, maxHeight = 60.dp)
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
